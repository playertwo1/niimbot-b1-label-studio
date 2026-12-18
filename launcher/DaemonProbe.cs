using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;

namespace NiimbotLabelStudioLauncher
{
    internal static class DaemonProbe
    {
        internal static readonly TimeSpan DefaultTimeout = TimeSpan.FromMilliseconds(300);

        internal static async Task<bool> PortInUseAsync(
            int port,
            CancellationToken cancellationToken = default,
            TimeSpan? timeout = null)
        {
            try
            {
                using TcpClient client = new();
                using CancellationTokenSource cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                cts.CancelAfter(timeout ?? DefaultTimeout);
                await client.ConnectAsync("127.0.0.1", port, cts.Token).ConfigureAwait(false);
                return client.Connected;
            }
            catch
            {
                return false;
            }
        }

        internal static bool PortInUse(int port, TimeSpan? timeout = null)
        {
            return PortInUseAsync(port, timeout: timeout).GetAwaiter().GetResult();
        }

        internal static async Task<(string Status, string BackendUrl)> GetDaemonStateAsync(
            int port,
            string daemonUrl,
            Func<bool> isDaemonProcessRunning,
            CancellationToken cancellationToken = default,
            TimeSpan? timeout = null)
        {
            if (await PortInUseAsync(port, cancellationToken, timeout).ConfigureAwait(false))
            {
                return ("ready", daemonUrl);
            }

            if (isDaemonProcessRunning())
            {
                return ("starting", "");
            }

            return ("unavailable", "");
        }

        internal static (string Status, string BackendUrl) GetDaemonState(
            int port,
            string daemonUrl,
            Func<bool> isDaemonProcessRunning,
            TimeSpan? timeout = null)
        {
            return GetDaemonStateAsync(port, daemonUrl, isDaemonProcessRunning, timeout: timeout)
                .GetAwaiter()
                .GetResult();
        }
    }
}
