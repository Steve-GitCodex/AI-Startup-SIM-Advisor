$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class AdvisorInput {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public MOUSEINPUT mi; }

  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, IntPtr pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);

  const uint LEFTDOWN = 0x0002, LEFTUP = 0x0004;

  public static void DpiAware() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }

  static void Button(uint flag) {
    var input = new INPUT { type = 0, mi = new MOUSEINPUT { dwFlags = flag } };
    if (SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) != 1) throw new InvalidOperationException("SendInput was blocked (error " + Marshal.GetLastWin32Error() + ")");
  }

  public static void Click(int x, int y) {
    SetCursorPos(x, y); Thread.Sleep(50);
    Button(LEFTDOWN); Thread.Sleep(60); Button(LEFTUP);
  }

  public static void Drag(int x1, int y1, int x2, int y2) {
    SetCursorPos(x1, y1); Thread.Sleep(50);
    Button(LEFTDOWN); Thread.Sleep(40);
    for (int i = 1; i <= 10; i++) { SetCursorPos(x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10); Thread.Sleep(20); }
    Button(LEFTUP);
  }

  public static string WaitClick(int button) {
    while ((GetAsyncKeyState(button) & 0x8000) != 0) Thread.Sleep(10);
    while ((GetAsyncKeyState(button) & 0x8000) == 0) {
      if ((GetAsyncKeyState(0x1B) & 0x8000) != 0) return "{\"cancelled\":true}";
      Thread.Sleep(10);
    }
    POINT p; GetCursorPos(out p);
    return "{\"x\":" + p.X + ",\"y\":" + p.Y + "}";
  }

  static IntPtr GameWindow(string processName) {
    foreach (var p in Process.GetProcessesByName(processName)) if (p.MainWindowHandle != IntPtr.Zero) return p.MainWindowHandle;
    return IntPtr.Zero;
  }

  public static bool FocusGame(string processName) {
    var h = GameWindow(processName);
    if (h == IntPtr.Zero) return false;
    if (IsIconic(h)) ShowWindow(h, 9);
    uint me = GetCurrentThreadId();
    uint front = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
    bool attached = front != 0 && front != me && AttachThreadInput(me, front, true);
    try {
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      BringWindowToTop(h);
      SetForegroundWindow(h);
    } finally {
      if (attached) AttachThreadInput(me, front, false);
    }
    return GetForegroundWindow() == h;
  }

  public static string Game(string processName) {
    var procs = Process.GetProcessesByName(processName);
    foreach (var p in procs) {
      var h = p.MainWindowHandle;
      if (h == IntPtr.Zero) continue;
      RECT r; GetWindowRect(h, out r);
      bool fg = GetForegroundWindow() == h;
      return "{\"hwnd\":" + h.ToInt64() + ",\"rect\":[" + r.Left + "," + r.Top + "," + r.Right + "," + r.Bottom + "],\"foreground\":" + (fg ? "true" : "false") + "}";
    }
    return "{\"hwnd\":0,\"rect\":null,\"foreground\":false}";
  }
}
'@

[AdvisorInput]::DpiAware()
[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $c = $line | ConvertFrom-Json
    switch ($c.cmd) {
      'cursor' { $p = New-Object AdvisorInput+POINT; [void][AdvisorInput]::GetCursorPos([ref]$p); $out = "{`"x`":$($p.X),`"y`":$($p.Y)}" }
      'setCursor' { [void][AdvisorInput]::SetCursorPos([int]$c.x, [int]$c.y); $out = '{"ok":true}' }
      'click' { [AdvisorInput]::Click([int]$c.x, [int]$c.y); $out = '{"ok":true}' }
      'drag' { [AdvisorInput]::Drag([int]$c.x1, [int]$c.y1, [int]$c.x2, [int]$c.y2); $out = '{"ok":true}' }
      'waitClick' { $button = 1; if ($c.button -eq 'right') { $button = 2 }; $out = [AdvisorInput]::WaitClick($button) }
      'focusGame' { $ok = [AdvisorInput]::FocusGame('AI Startup Simulator'); $out = "{`"ok`":$($ok.ToString().ToLower())}" }
      'game' { $out = [AdvisorInput]::Game('AI Startup Simulator') }
      default { $out = '{"error":"unknown command"}' }
    }
  } catch {
    $out = '{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}'
  }
  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
