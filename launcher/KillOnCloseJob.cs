using System.Diagnostics;
using System.Runtime.InteropServices;

namespace NiimbotLabelStudioLauncher
{
    /// <summary>
    /// Windows Job Object that kills its processes when the launcher exits for any reason
    /// (tray Exit, crash, End Task), so the daemon is never left running in the background.
    /// </summary>
    internal static partial class KillOnCloseJob
    {
        private const int ExtendedLimitInformation = 9;
        private const uint KillOnJobClose = 0x2000;
        private static IntPtr job = IntPtr.Zero;

        [StructLayout(LayoutKind.Sequential)]
        private struct BasicLimitInformation
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct IoCounters
        {
            public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
            public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ExtendedLimit
        {
            public BasicLimitInformation Basic;
            public IoCounters Io;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
        }

        [LibraryImport("kernel32.dll", EntryPoint = "CreateJobObjectW", StringMarshalling = StringMarshalling.Utf16, SetLastError = true)]
        private static partial IntPtr CreateJobObject(IntPtr attributes, string? name);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool SetInformationJobObject(IntPtr handle, int infoClass, IntPtr info, uint size);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool AssignProcessToJobObject(IntPtr handle, IntPtr process);

        public static void Add(Process process)
        {
            try
            {
                if (job == IntPtr.Zero)
                {
                    job = CreateJobObject(IntPtr.Zero, null);
                    if (job == IntPtr.Zero) return;

                    ExtendedLimit limit = new();
                    limit.Basic.LimitFlags = KillOnJobClose;
                    int size = Marshal.SizeOf<ExtendedLimit>();
                    IntPtr buffer = Marshal.AllocHGlobal(size);
                    try
                    {
                        Marshal.StructureToPtr(limit, buffer, false);
                        if (!SetInformationJobObject(job, ExtendedLimitInformation, buffer, (uint)size)) return;
                    }
                    finally
                    {
                        Marshal.FreeHGlobal(buffer);
                    }
                }

                AssignProcessToJobObject(job, process.Handle);
            }
            catch
            {
                // Best effort: StopDaemon() still kills the process on a normal exit.
            }
        }
    }
}
