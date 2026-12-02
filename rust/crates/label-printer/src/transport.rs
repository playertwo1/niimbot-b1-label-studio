use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use btleplug::api::{
    Central, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter,
    ValueNotification, WriteType,
};
use btleplug::platform::{Adapter, Manager, Peripheral};
use futures_util::{Stream, StreamExt};
use serialport::{SerialPort, SerialPortType};
use tokio::sync::{Mutex, OwnedMutexGuard};
use uuid::Uuid;

use crate::{Error, WireFrame, COMMAND_TIMEOUT};

#[cfg(windows)]
mod win32;

const SERVICE: Uuid = Uuid::from_u128(0xe7810a71_73ae_499d_8c15_faa9aef0c3f2);
const CHANNEL: Uuid = Uuid::from_u128(0xbef8d6c9_9c21_4c9e_b632_bd58c1009f9f);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const PACKET_INTERVAL: Duration = Duration::from_millis(10);

/// Exchange bytes with an explicitly opened connection. Implementations must
/// preserve byte order and release their connection if dropped. An empty read
/// indicates disconnection. Return at most 512 bytes per read.
#[async_trait]
pub trait Transport: Send {
    async fn write(&mut self, frame: &WireFrame, timeout: Duration) -> Result<(), Error>;
    async fn read(&mut self, timeout: Duration) -> Result<Vec<u8>, Error>;
    async fn close(&mut self) -> Result<(), Error>;
}

fn transport_error(error: impl std::fmt::Display) -> Error {
    Error::Transport(error.to_string())
}

fn io_error(error: std::io::Error) -> Error {
    match error.kind() {
        std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock => Error::Timeout,
        std::io::ErrorKind::BrokenPipe | std::io::ErrorKind::NotConnected => Error::Disconnected,
        _ => transport_error(error),
    }
}

/// List entry for an OS serial port, including Bluetooth Classic SPP.
#[derive(Debug, Clone)]
pub struct SerialDevice {
    pub port_name: String,
    pub friendly_name: String,
    pub port_type: SerialPortType,
}

pub struct SerialTransport {
    port: Option<Box<dyn SerialPort>>,
}

impl SerialTransport {
    /// List ports without opening them, using Windows friendly names when available.
    pub fn list() -> Result<Vec<SerialDevice>, Error> {
        #[cfg(windows)]
        let windows_names = win32::friendly_names();
        Ok(serialport::available_ports()
            .map_err(transport_error)?
            .into_iter()
            .map(|port| {
                let friendly_name = match &port.port_type {
                    SerialPortType::UsbPort(info) => info.product.clone(),
                    _ => None,
                }
                .filter(|name| !name.is_empty());
                #[cfg(windows)]
                let friendly_name = windows_names
                    .get(&port.port_name.to_ascii_uppercase())
                    .cloned()
                    .or(friendly_name);
                SerialDevice {
                    friendly_name: friendly_name.unwrap_or_else(|| port.port_name.clone()),
                    port_name: port.port_name,
                    port_type: port.port_type,
                }
            })
            .collect())
    }

    /// Open the named USB, serial or SPP port explicitly at 115200 baud.
    pub async fn open(port_name: &str) -> Result<Self, Error> {
        let port_name = port_name.to_owned();
        let port = tokio::task::spawn_blocking(move || {
            serialport::new(port_name, 115_200)
                .timeout(COMMAND_TIMEOUT)
                .open()
        })
        .await
        .map_err(transport_error)?
        .map_err(transport_error)?;
        Ok(Self { port: Some(port) })
    }

    async fn io<T: Send + 'static>(
        &mut self,
        timeout: Duration,
        operation: impl FnOnce(&mut dyn SerialPort) -> Result<T, Error> + Send + 'static,
    ) -> Result<T, Error> {
        // If the future is dropped, the worker closes its owned port when the OS call returns.
        let mut port = self.port.take().ok_or(Error::Disconnected)?;
        let (port, result) = tokio::task::spawn_blocking(move || {
            let result = port
                .set_timeout(timeout)
                .map_err(transport_error)
                .and_then(|()| operation(port.as_mut()));
            (port, result)
        })
        .await
        .map_err(transport_error)?;
        self.port = Some(port);
        result
    }
}

#[async_trait]
impl Transport for SerialTransport {
    async fn write(&mut self, frame: &WireFrame, timeout: Duration) -> Result<(), Error> {
        tokio::time::sleep(PACKET_INTERVAL).await;
        let bytes = frame.as_bytes().to_vec();
        self.io(timeout, move |port| {
            port.write_all(&bytes).map_err(io_error)
        })
        .await
    }

    async fn read(&mut self, timeout: Duration) -> Result<Vec<u8>, Error> {
        self.io(timeout, |port| {
            let mut buffer = vec![0; 512];
            let count = port.read(&mut buffer).map_err(io_error)?;
            buffer.truncate(count);
            Ok(buffer)
        })
        .await
    }

    async fn close(&mut self) -> Result<(), Error> {
        self.port.take();
        Ok(())
    }
}

/// A scanned BLE peripheral, kept opaque so opening selects the same adapter and device.
pub struct BleDevice {
    adapter: Adapter,
    peripheral: Peripheral,
    connection: Arc<Mutex<()>>,
    pub name: String,
    pub address: String,
}

pub struct BleTransport {
    adapter: Adapter,
    peripheral: Peripheral,
    characteristic: Option<Characteristic>,
    notifications: Option<Pin<Box<dyn Stream<Item = ValueNotification> + Send>>>,
    connection: Option<OwnedMutexGuard<()>>,
    runtime: tokio::runtime::Handle,
}

impl BleTransport {
    /// Discover NIIMBOT candidates by advertisement only, without connecting.
    pub async fn scan(duration: Duration) -> Result<Vec<BleDevice>, Error> {
        let manager = Manager::new().await.map_err(transport_error)?;
        let mut devices = Vec::new();
        for adapter in manager.adapters().await.map_err(transport_error)? {
            // Stop the watcher even if the caller drops the scan future.
            let watcher = adapter.clone();
            let scan = tokio::spawn(async move {
                watcher
                    .start_scan(ScanFilter::default())
                    .await
                    .map_err(transport_error)?;
                tokio::time::sleep(duration).await;
                watcher.stop_scan().await.map_err(transport_error)?;
                watcher.peripherals().await.map_err(transport_error)
            });
            for peripheral in scan.await.map_err(transport_error)?? {
                if let Some(properties) = peripheral.properties().await.map_err(transport_error)? {
                    let name = properties.local_name.unwrap_or_default();
                    if properties.services.contains(&SERVICE)
                        || name.starts_with("B1")
                        || name.to_ascii_uppercase().contains("NIIMBOT")
                    {
                        let address = peripheral.address().to_string();
                        devices.push(BleDevice {
                            adapter: adapter.clone(),
                            peripheral,
                            connection: Arc::new(Mutex::new(())),
                            name,
                            address,
                        });
                    }
                }
            }
        }
        Ok(devices)
    }

    /// Connect to the exact device selected by the caller, discover the B1
    /// channel and subscribe before any print bytes can be sent.
    pub async fn connect(device: &BleDevice) -> Result<Self, Error> {
        let connection = Arc::clone(&device.connection)
            .try_lock_owned()
            .map_err(|_| {
                Error::Transport("selected BLE device is already open or closing".into())
            })?;
        let mut link = Self {
            adapter: device.adapter.clone(),
            peripheral: device.peripheral.clone(),
            characteristic: None,
            notifications: None,
            connection: Some(connection),
            runtime: tokio::runtime::Handle::current(),
        };
        tokio::time::timeout(CONNECT_TIMEOUT, link.setup())
            .await
            .map_err(|_| Error::Timeout)??;
        Ok(link)
    }

    async fn setup(&mut self) -> Result<(), Error> {
        self.peripheral.connect().await.map_err(transport_error)?;
        self.peripheral
            .discover_services()
            .await
            .map_err(transport_error)?;
        let characteristic = self
            .peripheral
            .characteristics()
            .into_iter()
            .find(|item| {
                item.service_uuid == SERVICE
                    && item.uuid == CHANNEL
                    && item
                        .properties
                        .contains(CharPropFlags::NOTIFY | CharPropFlags::WRITE_WITHOUT_RESPONSE)
            })
            .ok_or_else(|| Error::Transport("B1 BLE characteristic not found".into()))?;
        self.notifications = Some(
            self.peripheral
                .notifications()
                .await
                .map_err(transport_error)?,
        );
        self.peripheral
            .subscribe(&characteristic)
            .await
            .map_err(transport_error)?;
        self.characteristic = Some(characteristic);
        Ok(())
    }
}

#[async_trait]
impl Transport for BleTransport {
    async fn write(&mut self, frame: &WireFrame, _timeout: Duration) -> Result<(), Error> {
        let characteristic = self.characteristic.as_ref().ok_or(Error::Disconnected)?;
        if !self
            .peripheral
            .is_connected()
            .await
            .map_err(transport_error)?
        {
            return Err(Error::Disconnected);
        }
        // Default ATT MTU 23 minus the write header. No negotiated MTU assumed.
        for chunk in frame.as_bytes().chunks(20) {
            tokio::time::sleep(PACKET_INTERVAL).await;
            self.peripheral
                .write(characteristic, chunk, WriteType::WithoutResponse)
                .await
                .map_err(transport_error)?;
        }
        Ok(())
    }

    async fn read(&mut self, _timeout: Duration) -> Result<Vec<u8>, Error> {
        let stream = self.notifications.as_mut().ok_or(Error::Disconnected)?;
        while let Some(notification) = stream.next().await {
            if notification.uuid == CHANNEL && !notification.value.is_empty() {
                return Ok(notification.value);
            }
        }
        Err(Error::Disconnected)
    }

    async fn close(&mut self) -> Result<(), Error> {
        self.notifications.take();
        if let Some(characteristic) = self.characteristic.take() {
            let _ = self.peripheral.unsubscribe(&characteristic).await;
        }
        if self.connection.is_some() {
            self.peripheral
                .disconnect()
                .await
                .map_err(transport_error)?;
            self.connection.take();
        }
        Ok(())
    }
}

impl Drop for BleTransport {
    fn drop(&mut self) {
        if let Some(connection) = self.connection.take() {
            let adapter = self.adapter.clone();
            let peripheral = self.peripheral.clone();
            self.runtime.spawn(async move {
                let (_adapter, _connection) = (adapter, connection);
                let _ = tokio::time::timeout(COMMAND_TIMEOUT, peripheral.disconnect()).await;
            });
        }
    }
}
