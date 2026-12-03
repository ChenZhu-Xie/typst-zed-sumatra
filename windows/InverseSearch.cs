using System;
using System.IO;
using System.Diagnostics;
using System.Text;
class InverseSearch {
    // CommandLineToArgvW-compatible quoting, including trailing backslashes.
    static string Quote(string value) {
        var result = new StringBuilder("\""); int slashes = 0;
        foreach (char c in value) {
            if (c == '\\') { slashes++; continue; }
            if (c == '"') { result.Append('\\', slashes * 2 + 1); result.Append(c); }
            else { result.Append('\\', slashes); result.Append(c); }
            slashes = 0;
        }
        result.Append('\\', slashes * 2); result.Append('"'); return result.ToString();
    }
    static int Main(string[] args) {
        string folder = AppDomain.CurrentDomain.BaseDirectory;
        try {
            if (args.Length != 2) throw new Exception("Expected metadata path and SyncTeX record ID");
            int record; if (!int.TryParse(args[1], out record) || record < 1) throw new Exception("Invalid record ID");
            string[] config = File.ReadAllLines(Path.Combine(folder, "launcher.txt"), Encoding.UTF8);
            var start = new ProcessStartInfo(config[0], Quote(config[1]) + " open " + Quote(args[0]) + " " + record);
            start.UseShellExecute = false; start.CreateNoWindow = true;
            start.RedirectStandardError = true;
            using (var child = Process.Start(start)) {
                string error = child.StandardError.ReadToEnd(); child.WaitForExit();
                if (child.ExitCode != 0) throw new Exception(error);
            }
            return 0;
        } catch (Exception e) {
            File.AppendAllText(Path.Combine(folder, "inverse-search.log"), DateTime.Now.ToString("s") + " " + e.Message + Environment.NewLine);
            return 1;
        }
    }
}
