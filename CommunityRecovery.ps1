[CmdletBinding()]
param([string]$PreviewImage)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase

$install = Join-Path $env:LOCALAPPDATA 'Programs\antigravity'
$exe = Join-Path $install 'Antigravity.exe'
$archive = Join-Path $install 'resources\app.asar'
$kit = Join-Path $env:USERPROFILE '.gemini\antigravity\custom_theme'
$patcher = Join-Path $kit 'injector\patch_asar_stable.py'
$desktop = [Environment]::GetFolderPath('Desktop')
$agyShortcut = Join-Path $desktop 'Antigravity.lnk'
$python = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe')
    (Get-Command python.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source)
) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1

[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="反重力社区版恢复" Width="540" SizeToContent="Height" MaxHeight="700" ResizeMode="NoResize"
        WindowStartupLocation="CenterScreen" Background="#F4F6FB" Foreground="#17284A"
        FontFamily="Microsoft YaHei UI" FontSize="14" UseLayoutRounding="True" SnapsToDevicePixels="True">
  <Window.Resources>
    <Style x:Key="Action" TargetType="Button">
      <Setter Property="Background" Value="#FFFFFF"/>
      <Setter Property="Foreground" Value="#263B60"/>
      <Setter Property="BorderBrush" Value="#D7E0EF"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="16,9"/>
      <Setter Property="FontWeight" Value="DemiBold"/>
      <Setter Property="MinHeight" Value="44"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Surface" Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="9" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center" RecognizesAccessKey="True"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="Surface" Property="Opacity" Value="0.88"/></Trigger>
              <Trigger Property="IsPressed" Value="True"><Setter TargetName="Surface" Property="Opacity" Value="0.73"/></Trigger>
              <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="Surface" Property="BorderBrush" Value="#2C74E7"/><Setter TargetName="Surface" Property="BorderThickness" Value="2"/></Trigger>
              <Trigger Property="IsEnabled" Value="False"><Setter TargetName="Surface" Property="Opacity" Value="0.47"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>
  <ScrollViewer VerticalScrollBarVisibility="Auto">
    <StackPanel x:Name="Layout" Margin="24">
      <Border CornerRadius="14" Padding="20,20,20,18">
        <Border.Background>
          <LinearGradientBrush StartPoint="0,0" EndPoint="1,1">
            <GradientStop Color="#192D53" Offset="0"/>
            <GradientStop Color="#26517E" Offset="1"/>
          </LinearGradientBrush>
        </Border.Background>
        <StackPanel>
          <TextBlock Text="反重力社区版恢复" Foreground="#FFFFFF" FontSize="25" FontWeight="SemiBold"/>
          <TextBlock Text="反重力更新后，重新接入你现有的社区功能。" Foreground="#E0EBFC" Margin="0,7,0,0" TextWrapping="Wrap"/>
        </StackPanel>
      </Border>
      <Border CornerRadius="12" Background="#FFFFFF" BorderBrush="#DCE4F1" BorderThickness="1" Padding="17" Margin="0,16,0,0">
        <StackPanel>
          <StackPanel Orientation="Horizontal">
            <Ellipse x:Name="Dot" Width="9" Height="9" Fill="#6885A9" VerticalAlignment="Center" Margin="0,0,9,0"/>
            <TextBlock x:Name="Status" Text="正在检查" FontSize="17" FontWeight="SemiBold" AutomationProperties.LiveSetting="Polite"/>
          </StackPanel>
          <TextBlock x:Name="Hint" Margin="18,5,0,0" Foreground="#425A7B" TextWrapping="Wrap"/>
          <TextBlock x:Name="Version" Margin="18,9,0,0" Foreground="#526888" FontSize="12" TextWrapping="Wrap"/>
        </StackPanel>
      </Border>
      <TextBlock Text="按现有配置恢复社区功能，保留账号与聊天资料。" Foreground="#425A7B" Margin="1,13,1,12" TextWrapping="Wrap"/>
      <Grid>
        <Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="10"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions>
        <Button x:Name="Repair" Style="{StaticResource Action}" Background="#245FBE" BorderBrush="#245FBE" Foreground="White" Content="恢复社区版" Grid.Column="0"/>
        <Button x:Name="Open" Style="{StaticResource Action}" Content="打开反重力" Grid.Column="2"/>
      </Grid>
      <Grid Margin="0,9,0,0">
        <Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="10"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions>
        <Button x:Name="Check" Style="{StaticResource Action}" Content="重新检查" Grid.Column="0"/>
        <Button x:Name="DetailsButton" Style="{StaticResource Action}" Content="查看详情" Grid.Column="2"/>
      </Grid>
      <StackPanel x:Name="Details" Visibility="Collapsed" Margin="0,10,0,0">
        <TextBox x:Name="Output" AutomationProperties.Name="诊断详情" IsReadOnly="True" TextWrapping="Wrap"
                 VerticalScrollBarVisibility="Auto" Height="130" FontFamily="Consolas, Microsoft YaHei UI" FontSize="12"
                 Background="#FFFFFF" BorderBrush="#D7E0EF" Foreground="#263B60" Padding="9"/>
        <Button x:Name="Copy" Style="{StaticResource Action}" Content="复制脱敏摘要" HorizontalAlignment="Right" Margin="0,7,0,0"/>
      </StackPanel>
    </StackPanel>
  </ScrollViewer>
</Window>
"@
$reader = [System.Xml.XmlNodeReader]::new($xaml)
$window = [Windows.Markup.XamlReader]::Load($reader)
$ui = @{}
foreach ($name in 'Layout','Dot','Status','Hint','Version','Repair','Open','Check','DetailsButton','Details','Output','Copy') {
    $ui[$name] = $window.FindName($name)
}
$script:job = $null
$script:canRepair = $false
$script:canOpen = $false
$script:lastExitCode = $null
$script:hostVersion = "未识别"
$script:kitVersion = "未识别"

function Show-State([string]$name,[string]$hint,[string]$color) {
    $ui.Status.Text = $name
    $ui.Hint.Text = $hint
    $ui.Dot.Fill = [Windows.Media.BrushConverter]::new().ConvertFromString($color)
}

function Update-Controls {
    $idle = $null -eq $script:job
    $ui.Repair.IsEnabled = $idle -and $script:canRepair
    $ui.Open.IsEnabled = $idle -and $script:canOpen
    $ui.Check.IsEnabled = $idle
}

function Get-LocalState {
    $script:canOpen = (Test-Path -LiteralPath $exe -PathType Leaf) -and (Test-Path -LiteralPath $agyShortcut -PathType Leaf)
    $script:canRepair = $false

    $hostVersion = if (Test-Path -LiteralPath $exe -PathType Leaf) { (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion }
    $kitVersion = [regex]::Match([string](Get-Content -LiteralPath (Join-Path $kit 'app\renderer.js') -TotalCount 35 -ErrorAction SilentlyContinue | Out-String), "const KIT_VERSION = '([^']+)'")
    $hostLabel = if ($hostVersion) { $hostVersion } else { '未找到' }
    $kitLabel = if ($kitVersion.Success) { $kitVersion.Groups[1].Value } else { '未识别' }
    $script:hostVersion = if ($hostLabel -match '^\d+(\.\d+){1,5}$') { $hostLabel } else { '未识别' }
    $script:kitVersion = if ($kitLabel -match '^\d+(\.\d+){1,5}$') { $kitLabel } else { '未识别' }
    $ui.Version.Text = "反重力 $hostLabel    ·    社区版 $kitLabel"
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf) -or -not (Test-Path -LiteralPath $archive -PathType Leaf)) {
        Show-State '反重力安装不完整' '请先完成反重力本体安装或更新，再回来点「重新检查」。' '#AB512D'
        $ui.Output.Text = "主程序：$exe`r`n程序包：$archive"
        return $false
    }
    if (-not (Test-Path -LiteralPath $patcher -PathType Leaf) -or -not $python) {
        Show-State '找不到本机恢复组件' '打开「查看详情」，查看缺失的组件。' '#AB512D'
        $ui.Output.Text = "恢复脚本：$patcher`r`n本机 Python：$python"
        return $false
    }
    $script:canRepair = $true
    return $true
}

function Invoke-Patch([string]$mode) {
    if ($script:job) { return }
    $script:lastExitCode = $null
    if (-not (Get-LocalState)) { Update-Controls; return }
    if ($mode -eq 'ensure') {
        try {
            $running = Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" -ErrorAction Stop |
                Where-Object { $_.CommandLine -notlike '*--import=*' } | Select-Object -First 1
            if ($running) {
                Show-State '请先退出反重力' '关闭反重力，包括托盘里的程序，然后再次点「恢复社区版」。' '#AB512D'
                Update-Controls
                return
            }
        } catch {
            # The patcher also checks process state before changing the archive.
        }
    }

    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $python
    $info.Arguments = '"{0}" --install-dir "{1}" --{2}' -f $patcher,$install,$mode
    $info.WorkingDirectory = $kit
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.StandardOutputEncoding = [Text.Encoding]::UTF8
    $info.StandardErrorEncoding = [Text.Encoding]::UTF8
    $info.EnvironmentVariables['PYTHONIOENCODING'] = 'utf-8'
    try {
        $process = [Diagnostics.Process]::Start($info)
        $script:job = @{
            Process = $process
            Out = $process.StandardOutput.ReadToEndAsync()
            Err = $process.StandardError.ReadToEndAsync()
            Mode = $mode
        }
        $message = if ($mode -eq 'ensure') { '正在恢复社区版' } else { '正在检查社区版' }
        Show-State $message '请稍等，完成后这里会显示结果。' '#3369BC'
        Update-Controls
        $timer.Start()
    } catch {
        $ui.Output.Text = $_.Exception.Message
        Show-State '恢复脚本启动失败' '打开「查看详情」了解原因。' '#AB512D'
        Update-Controls
    }
}

$timer = [Windows.Threading.DispatcherTimer]::new()
$timer.Interval = [TimeSpan]::FromMilliseconds(150)
$timer.Add_Tick({
    $jobNow = $script:job
    if (-not $jobNow -or -not $jobNow.Process.HasExited -or -not $jobNow.Out.IsCompleted -or -not $jobNow.Err.IsCompleted) { return }
    $timer.Stop()
    $exitCode = $jobNow.Process.ExitCode
    $script:lastExitCode = $exitCode
    $raw = ($jobNow.Out.Result + "`r`n" + $jobNow.Err.Result).Trim()
    $jobNow.Process.Dispose()
    $script:job = $null
    $ui.Output.Text = $raw
    if ($exitCode -ne 0) {
        if ($raw -match 'running; close') {
            Show-State '请先退出反重力' '关闭反重力后，再点「恢复社区版」。' '#AB512D'
        } elseif ($raw -match 'refusing to (patch|overwrite)|anchor count|candidate verification failed|missing or unpacked') {
            Show-State '此版本需要适配' '当前安装已保留。打开「查看详情」了解原因。' '#AB512D'
        } else {
            Show-State '处理失败' '打开「查看详情」了解原因。' '#AB512D'
        }
    } elseif ($jobNow.Mode -eq 'ensure') {
        Show-State '社区版已接入' '现在可以点「打开反重力」，检查社区功能。' '#187A62'
    } elseif ($raw -match '(?mi)^attach hook v2\s*:\s*True\s*$') {
        Show-State '已检测到社区版' '社区功能消失时，可以在完全退出反重力后试用「恢复社区版」。' '#187A62'
    } else {
        Show-State '社区版尚未接入' '请完全退出反重力，然后点「恢复社区版」。' '#AB681F'
    }
    Update-Controls
})

$ui.Repair.Add_Click({ Invoke-Patch 'ensure' })
$ui.Check.Add_Click({ Invoke-Patch 'check' })
$ui.Open.Add_Click({
    try {
        if (-not (Test-Path -LiteralPath $exe) -or -not (Test-Path -LiteralPath $agyShortcut)) { throw '找不到反重力或原桌面快捷方式。' }
        Start-Process -FilePath $agyShortcut
    } catch {
        $ui.Output.Text = $_.Exception.Message
        Show-State '无法打开反重力' '检查原来的反重力桌面图标，或打开「查看详情」。' '#AB512D'
    }
})
$ui.DetailsButton.Add_Click({
    $show = $ui.Details.Visibility -ne 'Visible'
    $ui.Details.Visibility = if ($show) { 'Visible' } else { 'Collapsed' }
    $ui.DetailsButton.Content = if ($show) { '收起详情' } else { '查看详情' }
})
function Format-DiagnosticSummary([string]$status, [string]$hostVersion, [string]$kitVersion, $exitCode) {
    $versions = foreach ($item in @($hostVersion, $kitVersion)) {
        if ($item -match '^\d+(\.\d+){1,5}$') { $item } else { '未识别' }
    }
    $allowedStates = @(
        '正在检查', '反重力安装不完整', '找不到本机恢复组件', '请先退出反重力', '正在恢复社区版',
        '正在检查社区版', '恢复脚本启动失败', '此版本需要适配', '处理失败',
        '社区版已接入', '已检测到社区版', '社区版尚未接入', '无法打开反重力'
    )
    if ($status -notin $allowedStates) { $status = '未识别' }
    $lines = @("反重力：$($versions[0])", "社区版：$($versions[1])", "状态：$status")
    if ($exitCode -is [int]) { $lines += "退出代码：$exitCode" }
    return $lines -join [Environment]::NewLine
}

$ui.Copy.Add_Click({
    try {
        [Windows.Clipboard]::SetText((Format-DiagnosticSummary $ui.Status.Text $script:hostVersion $script:kitVersion $script:lastExitCode))
        $ui.Copy.Content = '已复制脱敏摘要'
    } catch {
        $ui.Copy.Content = '请重试复制'
    }
})
$window.Add_Closing({
    param($sender,$eventArgs)
    if ($script:job -and $script:job.Mode -eq 'ensure') { $eventArgs.Cancel = $true }
})

if ($PreviewImage) {
    $null = Get-LocalState
    Update-Controls
    Show-State '社区版尚未接入' '请完全退出反重力，然后点「恢复社区版」。' '#AB681F'
    $element = [Windows.Controls.Border]::new()
    $element.Background = $window.Background
    $scroller = $window.Content
    $scroller.Content = $null
    $element.Child = $ui.Layout
    $element.Measure([Windows.Size]::new(522,640))
    $height = [int][Math]::Ceiling($element.DesiredSize.Height)
    $element.Arrange([Windows.Rect]::new(0,0,522,$height))
    $element.UpdateLayout()
    $bitmap = [Windows.Media.Imaging.RenderTargetBitmap]::new(522,$height,96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($element)
    $encoder = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
    $file = [IO.File]::Create($PreviewImage)
    try { $encoder.Save($file) } finally { $file.Dispose() }
    return
}
$window.Add_ContentRendered({ Invoke-Patch 'check' })
$null = $window.ShowDialog()


