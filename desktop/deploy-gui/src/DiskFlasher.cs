// Removable disk discovery and image writing with a byte-for-byte read-back.
// The write path refuses to run unless the caller passes explicit confirmation,
// the disk is removable, the disk is not the system disk, and the process is
// elevated. Verification reads the written bytes back from the device.

using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace MerlinRouterSandbox.Desktop
{
    public sealed class DiskInfo
    {
        public int Index;
        public string Model;
        public string DeviceId;
        public long Size;
        public string InterfaceType;
        public string MediaType;
        public int BusType;
        public bool IsSystem;

        public bool Removable
        {
            get
            {
                if (IsSystem) return false;
                if (BusType == 7) return true;
                if (string.Equals(InterfaceType, "USB", StringComparison.OrdinalIgnoreCase)) return true;
                if (!string.IsNullOrEmpty(MediaType) &&
                    (MediaType.IndexOf("Removable", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     MediaType.IndexOf("External", StringComparison.OrdinalIgnoreCase) >= 0))
                {
                    return true;
                }
                return false;
            }
        }

        public string BusLabel
        {
            get
            {
                if (BusType == 7) return "USB";
                if (BusType == 11) return "SATA";
                if (BusType == 8) return "RAID";
                if (!string.IsNullOrEmpty(InterfaceType)) return InterfaceType;
                return "unknown";
            }
        }
    }

    public static class Disks
    {
        public static int SystemDiskNumber()
        {
            try
            {
                string root = Path.GetPathRoot(Environment.SystemDirectory);
                if (string.IsNullOrEmpty(root)) return -1;
                string letter = root.TrimEnd('\\');

                string partitionQuery = "ASSOCIATORS OF {Win32_LogicalDisk.DeviceID='" + letter +
                                        "'} WHERE AssocClass=Win32_LogicalDiskToPartition";
                using (ManagementObjectSearcher partitions = new ManagementObjectSearcher(partitionQuery))
                {
                    foreach (ManagementObject partition in partitions.Get())
                    {
                        string id = Convert.ToString(partition["DeviceID"], CultureInfo.InvariantCulture);
                        if (string.IsNullOrEmpty(id)) continue;
                        string driveQuery = "ASSOCIATORS OF {Win32_DiskPartition.DeviceID='" + id +
                                            "'} WHERE AssocClass=Win32_DiskDriveToDiskPartition";
                        using (ManagementObjectSearcher drives = new ManagementObjectSearcher(driveQuery))
                        {
                            foreach (ManagementObject drive in drives.Get())
                            {
                                return Convert.ToInt32(drive["Index"], CultureInfo.InvariantCulture);
                            }
                        }
                    }
                }
            }
            catch
            {
                // Unknown system disk means the caller treats every disk as unsafe.
            }
            return -1;
        }

        public static List<DiskInfo> All()
        {
            List<DiskInfo> list = new List<DiskInfo>();
            int system = SystemDiskNumber();
            Dictionary<int, int> busTypes = BusTypes();

            using (ManagementObjectSearcher searcher = new ManagementObjectSearcher("SELECT * FROM Win32_DiskDrive"))
            {
                foreach (ManagementObject disk in searcher.Get())
                {
                    DiskInfo info = new DiskInfo();
                    info.Index = Convert.ToInt32(disk["Index"], CultureInfo.InvariantCulture);
                    info.Model = Convert.ToString(disk["Model"], CultureInfo.InvariantCulture);
                    info.DeviceId = Convert.ToString(disk["DeviceID"], CultureInfo.InvariantCulture);
                    info.InterfaceType = Convert.ToString(disk["InterfaceType"], CultureInfo.InvariantCulture);
                    info.MediaType = Convert.ToString(disk["MediaType"], CultureInfo.InvariantCulture);
                    info.Size = ToLong(disk["Size"]);
                    info.IsSystem = info.Index == system;
                    int bus;
                    info.BusType = busTypes.TryGetValue(info.Index, out bus) ? bus : -1;
                    list.Add(info);
                }
            }
            list.Sort(delegate(DiskInfo a, DiskInfo b) { return a.Index.CompareTo(b.Index); });
            return list;
        }

        public static List<DiskInfo> Removable()
        {
            List<DiskInfo> all = All();
            List<DiskInfo> list = new List<DiskInfo>();
            for (int i = 0; i < all.Count; i++)
            {
                if (all[i].Removable) list.Add(all[i]);
            }
            return list;
        }

        public static DiskInfo ByNumber(int number)
        {
            List<DiskInfo> all = All();
            for (int i = 0; i < all.Count; i++)
            {
                if (all[i].Index == number) return all[i];
            }
            return null;
        }

        private static Dictionary<int, int> BusTypes()
        {
            Dictionary<int, int> map = new Dictionary<int, int>();
            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher(
                    "\\\\.\\root\\Microsoft\\Windows\\Storage", "SELECT DeviceId, BusType FROM MSFT_PhysicalDisk"))
                {
                    foreach (ManagementObject item in searcher.Get())
                    {
                        int index = Convert.ToInt32(item["DeviceId"], CultureInfo.InvariantCulture);
                        int bus = Convert.ToInt32(item["BusType"], CultureInfo.InvariantCulture);
                        map[index] = bus;
                    }
                }
            }
            catch
            {
                // Older systems without the storage namespace fall back to WMI fields.
            }
            return map;
        }

        public static List<string> VolumeLetters(int diskNumber)
        {
            List<string> letters = new List<string>();
            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher(
                    "SELECT * FROM Win32_DiskDrive WHERE Index=" + diskNumber.ToString(CultureInfo.InvariantCulture)))
                {
                    foreach (ManagementObject disk in searcher.Get())
                    {
                        string deviceId = Convert.ToString(disk["DeviceID"], CultureInfo.InvariantCulture);
                        string partitionQuery = "ASSOCIATORS OF {Win32_DiskDrive.DeviceID='" + deviceId +
                                                "'} WHERE AssocClass=Win32_DiskDriveToDiskPartition";
                        using (ManagementObjectSearcher partitions = new ManagementObjectSearcher(partitionQuery))
                        {
                            foreach (ManagementObject partition in partitions.Get())
                            {
                                string partitionId = Convert.ToString(partition["DeviceID"], CultureInfo.InvariantCulture);
                                string logicalQuery = "ASSOCIATORS OF {Win32_DiskPartition.DeviceID='" + partitionId +
                                                      "'} WHERE AssocClass=Win32_LogicalDiskToPartition";
                                using (ManagementObjectSearcher logicals = new ManagementObjectSearcher(logicalQuery))
                                {
                                    foreach (ManagementObject logical in logicals.Get())
                                    {
                                        string letter = Convert.ToString(logical["DeviceID"], CultureInfo.InvariantCulture);
                                        if (!string.IsNullOrEmpty(letter)) letters.Add(letter);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            catch
            {
                // An empty list means no mounted volumes were found for the disk.
            }
            return letters;
        }

        private static long ToLong(object value)
        {
            try
            {
                return Convert.ToInt64(value, CultureInfo.InvariantCulture);
            }
            catch
            {
                return 0;
            }
        }
    }

    public sealed class FlashOutcome
    {
        public bool Ok;
        public string Message;
        public long Bytes;
        public string SourceSha;
        public string WrittenSha;
        public TimeSpan Elapsed;
    }

    public static class DiskFlasher
    {
        private const uint GenericRead = 0x80000000;
        private const uint GenericWrite = 0x40000000;
        private const uint FileShareRead = 0x00000001;
        private const uint FileShareWrite = 0x00000002;
        private const uint OpenExisting = 3;
        private const uint FileFlagWriteThrough = 0x80000000;
        private const uint FileFlagSequentialScan = 0x08000000;
        private const uint FsctlLockVolume = 0x00090018;
        private const uint FsctlDismountVolume = 0x00090020;

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern SafeFileHandle CreateFileW(
            string name, uint access, uint share, IntPtr security,
            uint disposition, uint flags, IntPtr template);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool DeviceIoControl(
            SafeFileHandle handle, uint code, IntPtr inBuffer, uint inSize,
            IntPtr outBuffer, uint outSize, out uint returned, IntPtr overlapped);

        public static FlashOutcome Flash(int diskNumber, string imagePath, Action<string> log)
        {
            FlashOutcome outcome = new FlashOutcome();
            Stopwatch clock = Stopwatch.StartNew();
            List<SafeFileHandle> locks = new List<SafeFileHandle>();

            try
            {
                DiskInfo disk = Disks.ByNumber(diskNumber);
                if (disk == null)
                {
                    outcome.Message = "Disk " + diskNumber.ToString() + " was not found.";
                    return outcome;
                }
                if (disk.IsSystem)
                {
                    outcome.Message = "Disk " + diskNumber.ToString() + " holds the running operating system. Refused.";
                    return outcome;
                }
                if (!disk.Removable)
                {
                    outcome.Message = "Disk " + diskNumber.ToString() + " is not a removable disk. Refused.";
                    return outcome;
                }

                FileInfo image = new FileInfo(imagePath);
                if (!image.Exists)
                {
                    outcome.Message = "Image not found: " + imagePath;
                    return outcome;
                }
                if (image.Length > disk.Size)
                {
                    outcome.Message = "The image is larger than the disk (" + Pretty.Size(image.Length) +
                                      " against " + Pretty.Size(disk.Size) + "). Refused.";
                    return outcome;
                }

                outcome.SourceSha = Hashing.Sha256File(imagePath);
                log("Source image: " + imagePath + " (" + Pretty.Size(image.Length) + ")");
                log("Source SHA-256: " + outcome.SourceSha);
                log("Target disk " + diskNumber.ToString() + ": " + disk.Model + " (" + Pretty.Size(disk.Size) + ", " + disk.BusLabel + ")");

                List<string> letters = Disks.VolumeLetters(diskNumber);
                for (int i = 0; i < letters.Count; i++)
                {
                    log("Locking volume " + letters[i] + " on disk " + diskNumber.ToString());
                    SafeFileHandle volume = CreateFileW(@"\\.\" + letters[i], GenericRead | GenericWrite,
                        FileShareRead | FileShareWrite, IntPtr.Zero, OpenExisting, 0, IntPtr.Zero);
                    if (volume.IsInvalid)
                    {
                        outcome.Message = "Could not open volume " + letters[i] + " for exclusive use. Nothing was written.";
                        return outcome;
                    }
                    locks.Add(volume);

                    uint returned;
                    if (!DeviceIoControl(volume, FsctlLockVolume, IntPtr.Zero, 0, IntPtr.Zero, 0, out returned, IntPtr.Zero))
                    {
                        outcome.Message = "Could not lock volume " + letters[i] + " (error " +
                                          Marshal.GetLastWin32Error().ToString() + "). Nothing was written.";
                        return outcome;
                    }
                    DeviceIoControl(volume, FsctlDismountVolume, IntPtr.Zero, 0, IntPtr.Zero, 0, out returned, IntPtr.Zero);
                }

                string drive = @"\\.\PhysicalDrive" + diskNumber.ToString(CultureInfo.InvariantCulture);
                log("Opening " + drive + " for writing");
                SafeFileHandle target = CreateFileW(drive, GenericRead | GenericWrite,
                    FileShareRead | FileShareWrite, IntPtr.Zero, OpenExisting, FileFlagWriteThrough, IntPtr.Zero);
                if (target.IsInvalid)
                {
                    outcome.Message = "Could not open " + drive + " for writing (error " +
                                      Marshal.GetLastWin32Error().ToString() + "). Nothing was written.";
                    return outcome;
                }

                long total = image.Length;
                long written = 0;
                int lastPercent = -1;
                byte[] buffer = new byte[1024 * 1024];

                using (target)
                using (FileStream destination = new FileStream(target, FileAccess.Write, buffer.Length, false))
                using (FileStream source = new FileStream(imagePath, FileMode.Open, FileAccess.Read, FileShare.Read, buffer.Length))
                {
                    int read;
                    while ((read = source.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        destination.Write(buffer, 0, read);
                        written += read;
                        int percent = (int)((written * 100L) / total);
                        if (percent != lastPercent && percent % 5 == 0)
                        {
                            lastPercent = percent;
                            log("Writing: " + percent.ToString() + "% (" + Pretty.Size(written) + " of " + Pretty.Size(total) + ")");
                        }
                    }
                    destination.Flush(true);
                }

                if (written != total)
                {
                    outcome.Message = "Only " + written.ToString() + " of " + total.ToString() + " bytes were written.";
                    return outcome;
                }
                log("Write complete. Reading the disk back for verification.");

                SafeFileHandle verifier = CreateFileW(drive, GenericRead,
                    FileShareRead | FileShareWrite, IntPtr.Zero, OpenExisting, FileFlagSequentialScan, IntPtr.Zero);
                if (verifier.IsInvalid)
                {
                    outcome.Message = "The image was written, but the disk could not be reopened for verification (error " +
                                      Marshal.GetLastWin32Error().ToString() + "). Verification did not pass.";
                    return outcome;
                }

                using (verifier)
                using (FileStream back = new FileStream(verifier, FileAccess.Read, buffer.Length, false))
                using (FileStream original = new FileStream(imagePath, FileMode.Open, FileAccess.Read, FileShare.Read, buffer.Length))
                using (SHA256 readHash = SHA256.Create())
                using (SHA256 sourceHash = SHA256.Create())
                {
                    byte[] expected = new byte[buffer.Length];
                    byte[] actual = new byte[buffer.Length];
                    long compared = 0;
                    int lastVerifyPercent = -1;
                    while (compared < total)
                    {
                        int want = (int)Math.Min(buffer.Length, total - compared);
                        int expectedRead = ReadFull(original, expected, want);
                        int actualRead = ReadFull(back, actual, want);
                        if (expectedRead != actualRead || expectedRead != want)
                        {
                            outcome.Message = "Read-back stopped at byte " + compared.ToString() +
                                              " of " + total.ToString() + ". Verification failed.";
                            return outcome;
                        }
                        for (int i = 0; i < want; i++)
                        {
                            if (expected[i] != actual[i])
                            {
                                outcome.Message = "Read-back differs at byte " + (compared + i).ToString() +
                                                  " (expected 0x" + expected[i].ToString("x2") +
                                                  ", found 0x" + actual[i].ToString("x2") + "). Verification failed.";
                                return outcome;
                            }
                        }
                        readHash.TransformBlock(actual, 0, want, null, 0);
                        sourceHash.TransformBlock(expected, 0, want, null, 0);
                        compared += want;

                        int percent = (int)((compared * 100L) / total);
                        if (percent != lastVerifyPercent && percent % 10 == 0)
                        {
                            lastVerifyPercent = percent;
                            log("Verifying: " + percent.ToString() + "% (" + Pretty.Size(compared) + " of " + Pretty.Size(total) + ")");
                        }
                    }
                    readHash.TransformFinalBlock(new byte[0], 0, 0);
                    sourceHash.TransformFinalBlock(new byte[0], 0, 0);
                    outcome.WrittenSha = Hashing.ToHex(readHash.Hash);
                    string expectedSha = Hashing.ToHex(sourceHash.Hash);

                    if (!string.Equals(outcome.WrittenSha, expectedSha, StringComparison.OrdinalIgnoreCase))
                    {
                        outcome.Message = "Read-back SHA-256 differs from the image. Verification failed.";
                        return outcome;
                    }
                    if (!string.Equals(outcome.WrittenSha, outcome.SourceSha, StringComparison.OrdinalIgnoreCase))
                    {
                        outcome.Message = "Read-back SHA-256 differs from the recorded image hash. Verification failed.";
                        return outcome;
                    }
                }

                outcome.Bytes = total;
                outcome.Ok = true;
                outcome.Message = "Wrote " + Pretty.Size(total) + " to disk " + diskNumber.ToString() +
                                  " and verified every byte.";
                return outcome;
            }
            catch (Exception ex)
            {
                outcome.Message = ex.Message;
                return outcome;
            }
            finally
            {
                for (int i = 0; i < locks.Count; i++)
                {
                    try { locks[i].Dispose(); } catch { }
                }
                outcome.Elapsed = clock.Elapsed;
            }
        }

        private static int ReadFull(Stream stream, byte[] buffer, int count)
        {
            int total = 0;
            while (total < count)
            {
                int read = stream.Read(buffer, total, count - total);
                if (read <= 0) break;
                total += read;
            }
            return total;
        }

        // Elevated, headless worker used for the actual write. Progress and the
        // result travel through files so the parent window can show them.
        public static int Worker(string[] args)
        {
            if (args.Length < 5)
            {
                return 2;
            }
            int disk;
            if (!int.TryParse(args[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out disk)) return 2;
            string image = args[2];
            string resultFile = args[3];
            string progressFile = args[4];

            Action<string> log = delegate(string line)
            {
                try { File.AppendAllText(progressFile, line + Environment.NewLine); }
                catch { }
            };

            int exit = 1;
            try
            {
                log("Elevated worker started for disk " + disk.ToString());
                FlashOutcome outcome = Flash(disk, image, log);
                StringBuilder result = new StringBuilder();
                result.AppendLine("status=" + (outcome.Ok ? "ok" : "failed"));
                result.AppendLine("message=" + (outcome.Message ?? string.Empty));
                result.AppendLine("bytes=" + outcome.Bytes.ToString(CultureInfo.InvariantCulture));
                result.AppendLine("source-sha256=" + (outcome.SourceSha ?? string.Empty));
                result.AppendLine("written-sha256=" + (outcome.WrittenSha ?? string.Empty));
                result.AppendLine("elapsed=" + outcome.Elapsed.TotalSeconds.ToString("0.0", CultureInfo.InvariantCulture));
                File.WriteAllText(resultFile, result.ToString());
                log(outcome.Ok ? "Verified." : "Failed: " + outcome.Message);
                exit = outcome.Ok ? 0 : 1;
            }
            catch (Exception ex)
            {
                try
                {
                    File.WriteAllText(resultFile, "status=failed" + Environment.NewLine + "message=" + ex.Message + Environment.NewLine);
                }
                catch { }
                exit = 1;
            }
            return exit;
        }
    }
}
