using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

namespace NiimbotLabelStudioLauncher
{
    internal static class Program
    {
        private const string AppUrl = "http://localhost:5173";
        private const string DaemonUrl = "http://localhost:8000";
        private const int DaemonPort = 8000;
        private const string MutexName = "Global\\NiimbotB1LabelStudioLauncherMutex";
        private static WebApplication? webApp;
        private static Process? daemon;
        private static NotifyIcon? trayIcon;
        private static ContextMenuStrip? trayMenu;

        [STAThread]
        private static void Main()
        {
            using Mutex mutex = new(true, MutexName, out bool isNewInstance);
            if (!isNewInstance)
            {
                OpenBrowser(AppUrl);
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            try
            {
                StartDaemon();
                StartServer();
            }
            catch (Exception ex)
            {
                StopServer();
                StopDaemon();
                MessageBox.Show(
                    "Não foi possível iniciar o Niimbot Label Studio.\n\n" +
                    "Confira se a pasta portátil está completa e se a porta localhost:5173 está livre.\n\n" +
                    "Detalhes: " + ex.Message,
                    "Niimbot B1 Label Studio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            Application.ApplicationExit += OnApplicationExit;
            OpenBrowser(AppUrl);
            SetupTray();
            Application.Run();
        }

        private static void StartServer()
        {
            string webRoot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
            if (!File.Exists(Path.Combine(webRoot, "index.html")))
            {
                throw new FileNotFoundException(
                    "Os arquivos do aplicativo não foram encontrados na pasta wwwroot.",
                    Path.Combine(webRoot, "index.html")
                );
            }

            WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions
            {
                ContentRootPath = AppContext.BaseDirectory,
                WebRootPath = webRoot,
                Args = Array.Empty<string>()
            });

            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(options => options.ListenLocalhost(5173));

            WebApplication server = builder.Build();
            // Tells the web app whether the bundled daemon (print relay) is starting, ready, or unavailable.
            server.MapGet("/launcher.json", async (CancellationToken cancellationToken) =>
            {
                (string status, string backendUrl) = await GetDaemonStateAsync(cancellationToken);
                return Results.Json(new { status, backendUrl });
            });
            server.UseDefaultFiles();
            server.UseStaticFiles();
            server.MapFallbackToFile("index.html");
            server.StartAsync().GetAwaiter().GetResult();
            webApp = server;
        }

        private static async Task<bool> PortInUseAsync(int port, CancellationToken cancellationToken = default)
        {
            try
            {
                using TcpClient client = new();
                using CancellationTokenSource cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                cts.CancelAfter(TimeSpan.FromMilliseconds(300));
                await client.ConnectAsync("127.0.0.1", port, cts.Token);
                return client.Connected;
            }
            catch
            {
                return false;
            }
        }

        private static bool PortInUse(int port)
        {
            return PortInUseAsync(port).GetAwaiter().GetResult();
        }

        private static bool IsDaemonProcessRunning()
        {
            Process? process = daemon;
            if (process is null) return false;

            try
            {
                return !process.HasExited;
            }
            catch
            {
                return false;
            }
        }

        private static async Task<(string Status, string BackendUrl)> GetDaemonStateAsync(CancellationToken cancellationToken = default)
        {
            if (await PortInUseAsync(DaemonPort, cancellationToken))
            {
                return ("ready", DaemonUrl);
            }

            if (IsDaemonProcessRunning())
            {
                return ("starting", "");
            }

            return ("unavailable", "");
        }

        private static (string Status, string BackendUrl) GetDaemonState()
        {
            return GetDaemonStateAsync().GetAwaiter().GetResult();
        }

        // The daemon is the bundled FastAPI print relay (daemon/niimbot-daemon.exe). A daemon that is already
        // listening on port 8000 (for example Docker) is reused instead of starting a second one.
        private static void StartDaemon()
        {
            if (IsDaemonProcessRunning() || PortInUse(DaemonPort)) return;

            if (daemon is not null)
            {
                try { daemon.Dispose(); } catch { }
                daemon = null;
            }

            string exe = Path.Combine(AppContext.BaseDirectory, "daemon", "niimbot-daemon.exe");
            if (!File.Exists(exe)) return;

            try
            {
                daemon = Process.Start(new ProcessStartInfo
                {
                    FileName = exe,
                    WorkingDirectory = Path.GetDirectoryName(exe)!,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                });
                if (daemon is not null) KillOnCloseJob.Add(daemon);
            }
            catch
            {
                daemon = null;
            }
        }

        private static void StopDaemon()
        {
            Process? process = daemon;
            daemon = null;
            if (process is null) return;

            try
            {
                if (!process.HasExited) process.Kill(entireProcessTree: true);
                process.WaitForExit(3000);
            }
            catch { }
            finally
            {
                process.Dispose();
            }
        }

        private static void RestartServer()
        {
            try
            {
                StopServer();
                StopDaemon();
                StartDaemon();
                StartServer();
                OpenBrowser(AppUrl);
            }
            catch (Exception ex)
            {
                StopServer();
                StopDaemon();
                MessageBox.Show(
                    "Não foi possível reiniciar o servidor local.\n\nDetalhes: " + ex.Message,
                    "Niimbot B1 Label Studio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            }
        }

        private static void OpenBrowser(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = url,
                    UseShellExecute = true
                });
            }
            catch
            {
                try
                {
                    Process.Start(new ProcessStartInfo("explorer.exe", url)
                    {
                        UseShellExecute = true
                    });
                }
                catch
                {
                    MessageBox.Show(
                        "Não foi possível abrir o navegador. Acesse " + url + " manualmente.",
                        "Niimbot B1 Label Studio",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                }
            }
        }

        private static void SetupTray()
        {
            trayMenu = new ContextMenuStrip();
            trayMenu.Items.Add("🌐 Abrir no Navegador", null, (_, _) => OpenBrowser(AppUrl));
            trayMenu.Items.Add("📋 Copiar Link (" + AppUrl + ")", null, (_, _) =>
            {
                try { Clipboard.SetText(AppUrl); } catch { }
            });
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add(new ToolStripMenuItem("🖨️ Daemon de impressão (porta " + DaemonPort + ")") { Enabled = false });
            trayMenu.Opening += (_, _) =>
            {
                (string status, _) = GetDaemonState();
                string label = status switch
                {
                    "ready" => "✅ Daemon ativo",
                    "starting" => "⏳ Daemon iniciando",
                    _ => "⚠️ Daemon parado"
                };
                trayMenu.Items[3].Text = label + " (porta " + DaemonPort + ")";
            };
            trayMenu.Items.Add("🔄 Reiniciar Servidor e Daemon", null, (_, _) => RestartServer());
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add("❌ Sair do Estúdio", null, (_, _) => Application.Exit());

            Icon appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;
            trayIcon = new NotifyIcon
            {
                Text = "Niimbot B1 Label Studio",
                Icon = appIcon,
                ContextMenuStrip = trayMenu,
                Visible = true
            };

            trayIcon.DoubleClick += (_, _) => OpenBrowser(AppUrl);
            trayIcon.ShowBalloonTip(
                3000,
                "Niimbot B1 Label Studio",
                "Estúdio pronto em " + AppUrl + ". Clique no ícone da bandeja para opções.",
                ToolTipIcon.Info
            );
        }

        private static void StopServer()
        {
            WebApplication? server = webApp;
            webApp = null;
            if (server is null) return;

            try { server.StopAsync().GetAwaiter().GetResult(); } catch { }
            try { server.DisposeAsync().AsTask().GetAwaiter().GetResult(); } catch { }
        }

        private static void OnApplicationExit(object? sender, EventArgs e)
        {
            StopServer();
            StopDaemon();

            if (trayIcon is not null)
            {
                trayIcon.Visible = false;
                trayIcon.Dispose();
                trayIcon = null;
            }

            trayMenu?.Dispose();
            trayMenu = null;
        }
    }
}
