use std::collections::HashMap;
use std::mem::{size_of, size_of_val};
use std::ptr;

use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
    SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiGetClassDevsW,
    SetupDiGetDeviceRegistryPropertyW, DIGCF_PRESENT, GUID_DEVCLASS_PORTS, SPDRP_FRIENDLYNAME,
    SP_DEVINFO_DATA,
};
use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;

pub(super) fn friendly_names() -> HashMap<String, String> {
    let mut names = HashMap::new();
    // SetupAPI only reads device metadata. No device interface or COM port is opened.
    // The class GUID, structures and UTF-16 buffer remain valid for each call.
    unsafe {
        let set = SetupDiGetClassDevsW(&GUID_DEVCLASS_PORTS, ptr::null(), 0, DIGCF_PRESENT);
        if set == INVALID_HANDLE_VALUE {
            return names;
        }
        for index in 0.. {
            let mut info = SP_DEVINFO_DATA {
                cbSize: size_of::<SP_DEVINFO_DATA>() as u32,
                ClassGuid: GUID_DEVCLASS_PORTS,
                DevInst: 0,
                Reserved: 0,
            };
            if SetupDiEnumDeviceInfo(set, index, &mut info) == 0 {
                break;
            }
            let mut buf = [0u16; 512];
            if SetupDiGetDeviceRegistryPropertyW(
                set,
                &info,
                SPDRP_FRIENDLYNAME,
                ptr::null_mut(),
                buf.as_mut_ptr().cast(),
                size_of_val(&buf) as u32,
                ptr::null_mut(),
            ) != 0
            {
                let end = buf.iter().position(|&unit| unit == 0).unwrap_or(buf.len());
                let name = String::from_utf16_lossy(&buf[..end]);
                // shortcut: match the normal SetupAPI "(COMn)" suffix; use PortName
                // registry lookup if a driver omits the suffix from a friendly name.
                if let Some(port) = name
                    .rsplit_once('(')
                    .and_then(|(_, port)| port.strip_suffix(')'))
                {
                    names.insert(port.to_ascii_uppercase(), name);
                }
            }
        }
        SetupDiDestroyDeviceInfoList(set);
    }
    names
}
