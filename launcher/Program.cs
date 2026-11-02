using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace NiimbotLabelStudioLauncher
{
    static class Program
    {
        private const string AppUrl = "http://localhost:5173";
        private const string MutexName = "Global\\NiimbotB1LabelStudioLauncherMutex";
        private static Process serverProcess;
        private static NotifyIcon trayIcon;
        private static ContextMenu trayMenu;
        private static string projectRoot;
        private static string frontendDir;

        [STAThread]
        static void Main()
        {
            // 1. Single instance check
            bool isNewInstance;
            using (Mutex mutex = new Mutex(true, MutexName, out isNewInstance))
            {
                if (!isNewInstance)
                {
                    // Already running: open the browser and exit
                    OpenBrowser(AppUrl);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                LocateDirectories();

                // 2. Start server if not already responding
                EnsureServerRunning();

                // 3. Open browser
                OpenBrowser(AppUrl);

                // 4. Setup System Tray icon
                SetupTray();

                // 5. Cleanup on exit
                Application.ApplicationExit += OnApplicationExit;
                AppDomain.CurrentDomain.ProcessExit += (s, e) => KillServer();

                Application.Run();
            }
        }

        private static void LocateDirectories()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');

            // Check if current dir is project root
            if (Directory.Exists(Path.Combine(baseDir, "frontend")))
            {
                projectRoot = baseDir;
            }
            // Check if parent dir is project root
            else if (Directory.Exists(Path.Combine(Path.GetDirectoryName(baseDir), "frontend")))
            {
                projectRoot = Path.GetDirectoryName(baseDir);
            }
            // Fallback default
            else
            {
                projectRoot = @"C:\Users\notefael\projetos\niimbot-b1-label-studio";
            }

            frontendDir = Path.Combine(projectRoot, "frontend");
        }

        private static bool IsServerResponding(string url, int timeoutMs = 800)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = timeoutMs;
                req.Method = "GET";
                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                {
                    return res.StatusCode == HttpStatusCode.OK || (int)res.StatusCode < 400;
                }
            }
            catch
            {
                return false;
            }
        }

        private static void EnsureServerRunning()
        {
            if (IsServerResponding(AppUrl))
            {
                return; // Already running
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c npm run dev",
                    WorkingDirectory = frontendDir,
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    WindowStyle = ProcessWindowStyle.Hidden
                };

                serverProcess = Process.Start(psi);

                // Wait up to 15 seconds for Vite to start
                for (int i = 0; i < 60; i++)
                {
                    Thread.Sleep(250);
                    if (IsServerResponding(AppUrl, 400))
                    {
                        break;
                    }
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Não foi possível iniciar o servidor local do Niimbot Label Studio.\n\nDetalhes: " + ex.Message,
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
                    Process.Start("explorer.exe", url);
                }
                catch { }
            }
        }

        private static void SetupTray()
        {
            trayMenu = new ContextMenu();
            trayMenu.MenuItems.Add(new MenuItem("🌐 Abrir no Navegador", (s, e) => OpenBrowser(AppUrl)) { DefaultItem = true });
            trayMenu.MenuItems.Add(new MenuItem("📋 Copiar Link (" + AppUrl + ")", (s, e) =>
            {
                try { Clipboard.SetText(AppUrl); } catch { }
            }));
            trayMenu.MenuItems.Add("-");
            trayMenu.MenuItems.Add(new MenuItem("🔄 Reiniciar Servidor", (s, e) =>
            {
                KillServer();
                EnsureServerRunning();
                OpenBrowser(AppUrl);
            }));
            trayMenu.MenuItems.Add("-");
            trayMenu.MenuItems.Add(new MenuItem("❌ Sair do Estúdio", (s, e) =>
            {
                trayIcon.Visible = false;
                Application.Exit();
            }));

            // Load icon from assets or extract from executable
            Icon appIcon = null;
            string iconPath = Path.Combine(projectRoot, @"assets\icon.ico");
            if (File.Exists(iconPath))
            {
                try { appIcon = new Icon(iconPath); } catch { }
            }
            if (appIcon == null)
            {
                try { appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            }
            if (appIcon == null)
            {
                appIcon = SystemIcons.Application;
            }

            trayIcon = new NotifyIcon
            {
                Text = "Niimbot B1 Label Studio",
                Icon = appIcon,
                ContextMenu = trayMenu,
                Visible = true
            };

            trayIcon.DoubleClick += (s, e) => OpenBrowser(AppUrl);

            trayIcon.ShowBalloonTip(
                3000,
                "Niimbot B1 Label Studio",
                "Estúdio pronto em " + AppUrl + "!\nClique no ícone da bandeja para opções.",
                ToolTipIcon.Info
            );
        }

        private static void KillServer()
        {
            if (serverProcess != null && !serverProcess.HasExited)
            {
                try
                {
                    // Kill process tree
                    Process p = Process.Start(new ProcessStartInfo
                    {
                        FileName = "taskkill",
                        Arguments = "/F /T /PID " + serverProcess.Id,
                        CreateNoWindow = true,
                        UseShellExecute = false
                    });
                    if (p != null)
                    {
                        p.WaitForExit(3000);
                    }
                }
                catch { }
                serverProcess = null;
            }
        }

        private static void OnApplicationExit(object sender, EventArgs e)
        {
            KillServer();
            if (trayIcon != null)
            {
                trayIcon.Visible = false;
                trayIcon.Dispose();
            }
        }
    }
}
