using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;
using NiimbotLabelStudioLauncher;
using Xunit;

namespace NiimbotLabelStudioLauncher.Tests;

public sealed class DaemonProbeTests
{
    private const string DaemonUrl = "http://localhost:8000";
    private static readonly TimeSpan DeadlockTimeout = TimeSpan.FromSeconds(5);

    /// <summary>
    /// Simulates a single-threaded UI SynchronizationContext (like WindowsFormsSynchronizationContext)
    /// while the UI thread is synchronously blocked inside an event handler. Because the thread is
    /// blocked in .GetAwaiter().GetResult(), any continuation posted back to this context cannot run
    /// until after the synchronous call returns — causing a deadlock if any inner await omits
    /// ConfigureAwait(false).
    /// </summary>
    private sealed class SingleThreadBlockingSynchronizationContext : SynchronizationContext
    {
        private readonly ConcurrentQueue<(SendOrPostCallback Callback, object? State)> _queue = new();
        private int _postCount;

        public int PostCount => Volatile.Read(ref _postCount);

        public override void Post(SendOrPostCallback d, object? state)
        {
            Interlocked.Increment(ref _postCount);
            _queue.Enqueue((d, state));
        }

        public override void Send(SendOrPostCallback d, object? state)
        {
            d(state);
        }
    }

    private static (T Result, int PostCount) RunOnSingleThreadSyncContext<T>(Func<T> action)
    {
        T? result = default;
        Exception? exception = null;
        var syncContext = new SingleThreadBlockingSynchronizationContext();

        var thread = new Thread(() =>
        {
            SynchronizationContext? previous = SynchronizationContext.Current;
            SynchronizationContext.SetSynchronizationContext(syncContext);
            try
            {
                result = action();
            }
            catch (Exception ex)
            {
                exception = ex;
            }
            finally
            {
                SynchronizationContext.SetSynchronizationContext(previous);
            }
        })
        {
            IsBackground = true,
            Name = "DaemonProbeSyncContextTestThread"
        };

        thread.Start();
        bool completed = thread.Join(DeadlockTimeout);
        Assert.True(completed, $"Synchronous probe deadlocked on single-threaded SynchronizationContext (PostCount={syncContext.PostCount}).");

        if (exception is not null)
        {
            throw new InvalidOperationException("Action threw an unexpected exception on the single-threaded SynchronizationContext.", exception);
        }

        return (result!, syncContext.PostCount);
    }

    private static int GetUnusedPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }

    [Fact]
    public void PortInUse_OpenPort_DoesNotDeadlockOnSingleThreadedSynchronizationContext()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;

        (bool inUse, int postCount) = RunOnSingleThreadSyncContext(() => DaemonProbe.PortInUse(port));

        Assert.True(inUse);
        Assert.Equal(0, postCount);
    }

    [Fact]
    public void PortInUse_ClosedPort_DoesNotDeadlockOnSingleThreadedSynchronizationContext()
    {
        int port = GetUnusedPort();

        (bool inUse, int postCount) = RunOnSingleThreadSyncContext(() => DaemonProbe.PortInUse(port));

        Assert.False(inUse);
        Assert.Equal(0, postCount);
    }

    [Fact]
    public void GetDaemonState_OpenPort_ReturnsReadyWithoutDeadlock()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;

        ((string Status, string BackendUrl) state, int postCount) = RunOnSingleThreadSyncContext(
            () => DaemonProbe.GetDaemonState(port, DaemonUrl, () => false));

        Assert.Equal("ready", state.Status);
        Assert.Equal(DaemonUrl, state.BackendUrl);
        Assert.Equal(0, postCount);
    }

    [Fact]
    public void GetDaemonState_ClosedPort_ProcessRunning_ReturnsStartingWithoutDeadlock()
    {
        int port = GetUnusedPort();

        ((string Status, string BackendUrl) state, int postCount) = RunOnSingleThreadSyncContext(
            () => DaemonProbe.GetDaemonState(port, DaemonUrl, () => true));

        Assert.Equal("starting", state.Status);
        Assert.Equal("", state.BackendUrl);
        Assert.Equal(0, postCount);
    }

    [Fact]
    public void GetDaemonState_ClosedPort_ProcessNotRunning_ReturnsUnavailableWithoutDeadlock()
    {
        int port = GetUnusedPort();

        ((string Status, string BackendUrl) state, int postCount) = RunOnSingleThreadSyncContext(
            () => DaemonProbe.GetDaemonState(port, DaemonUrl, () => false));

        Assert.Equal("unavailable", state.Status);
        Assert.Equal("", state.BackendUrl);
        Assert.Equal(0, postCount);
    }

    [Fact]
    public async Task PortInUseAsync_PreCanceledToken_ReturnsFalseWithoutThrowing()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        using var cts = new CancellationTokenSource();
        cts.Cancel();

        bool inUse = await DaemonProbe.PortInUseAsync(port, cts.Token);

        Assert.False(inUse);
    }

    [Fact]
    public async Task GetDaemonStateAsync_PreCanceledToken_ReturnsUnavailableWithoutThrowing()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        using var cts = new CancellationTokenSource();
        cts.Cancel();

        (string status, string backendUrl) = await DaemonProbe.GetDaemonStateAsync(
            port,
            DaemonUrl,
            () => false,
            cts.Token);

        Assert.Equal("unavailable", status);
        Assert.Equal("", backendUrl);
    }

    [Fact]
    public void Program_GetDaemonStateAsync_UsesConfigureAwaitFalse()
    {
        string repoRoot = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", ".."));
        string programPath = Path.Combine(repoRoot, "launcher", "Program.cs");
        string source = File.ReadAllText(programPath);

        Assert.Contains("await PortInUseAsync(DaemonPort, cancellationToken).ConfigureAwait(false)", source);
    }
}
