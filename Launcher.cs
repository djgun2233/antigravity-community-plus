using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class Launcher
{
    [STAThread]
    private static void Main()
    {
        try
        {
            string folder = AppDomain.CurrentDomain.BaseDirectory;
            string script = Path.Combine(folder, "CommunityRecovery.ps1");
            if (!File.Exists(script))
                throw new FileNotFoundException("找不到社区版恢复工具组件。", script);

            string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
            string powershell = Path.Combine(windows, @"System32\WindowsPowerShell\v1.0\powershell.exe");
            var info = new ProcessStartInfo
            {
                FileName = powershell,
                Arguments = "-NoLogo -NoProfile -STA -File \"" + script + "\"",
                WorkingDirectory = folder,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using (Process window = Process.Start(info))
            {
                window.WaitForExit();
                if (window.ExitCode != 0)
                    throw new InvalidOperationException("恢复窗口启动失败（错误代码 " + window.ExitCode + "）。");
            }
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "反重力社区版恢复", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
