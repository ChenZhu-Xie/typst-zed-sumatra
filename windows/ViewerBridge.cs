using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
class ViewerBridge {
 delegate bool EnumProc(IntPtr h, IntPtr p);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int n);
 [StructLayout(LayoutKind.Sequential)] struct Copy { public IntPtr tag; public int size; public IntPtr data; }
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,ref Copy c,uint flags,uint timeout,out IntPtr result);
 static string Q(string s) { if(s.Contains("\"")||s.Contains("\r")||s.Contains("\n"))throw new Exception("Invalid path"); return "\""+s+"\""; }
 static IntPtr Find(string exe) {
  IntPtr found=IntPtr.Zero;
  EnumWindows(delegate(IntPtr h,IntPtr unused) { var name=new StringBuilder(128); GetClassName(h,name,128); if(name.ToString()!="SUMATRA_PDF_FRAME")return true; uint id; GetWindowThreadProcessId(h,out id); try { if(String.Equals(Path.GetFullPath(Process.GetProcessById((int)id).MainModule.FileName),exe,StringComparison.OrdinalIgnoreCase)){found=h;return false;} } catch {} return true; },IntPtr.Zero); return found;
 }
 static int Main(string[] a) { try {
  if(a.Length<3)throw new Exception("Usage: ViewerBridge exe profile [Sumatra arguments]");
  string exe=Path.GetFullPath(a[0]),profile=Path.GetFullPath(a[1]);
  string pdf=a[a.Length-1],source=null,line=null,page=null,scroll="0,0";
  for(int i=2;i<a.Length;i++) { if(a[i]=="-forward-search"){source=a[++i];line=a[++i];} else if(a[i]=="-page")page=a[++i]; else if(a[i]=="-scroll")scroll=a[++i]; }
  if(source!=null)Int32.Parse(line); if(page!=null)Int32.Parse(page);
  string settings=Path.Combine(profile,"SumatraPDF-settings.txt");
  if(!System.Text.RegularExpressions.Regex.IsMatch(File.ReadAllText(settings),@"(?m)^ReuseInstance\s*=\s*false\s*$"))throw new Exception("Profile must set ReuseInstance = false");
  using(var mutex=new Mutex(false,"Local\\SumatraBridge-"+BitConverter.ToString(System.Security.Cryptography.SHA256.Create().ComputeHash(Encoding.UTF8.GetBytes(exe.ToLowerInvariant()))).Replace("-",""))) {
   bool locked=false; try { try {locked=mutex.WaitOne(20000);}catch(AbandonedMutexException){locked=true;} if(!locked)throw new Exception("Viewer lock timeout");
   IntPtr h=Find(exe);
   if(h==IntPtr.Zero){ var p=Process.Start(new ProcessStartInfo(exe,"-appdata "+Q(profile)){UseShellExecute=false}); for(int i=0;i<100 && h==IntPtr.Zero;i++){Thread.Sleep(100);h=Find(exe);} if(h==IntPtr.Zero)throw new Exception("Target viewer did not open"); }
   string command="[Open("+Q(pdf)+",0,1,0)]";
   if(source!=null)command+="[ForwardSearch("+Q(pdf)+","+Q(source)+","+line+",0,0,1)]";
   else if(page!=null)command+="[GotoPage("+Q(pdf)+","+page+")]";
   IntPtr data=Marshal.StringToHGlobalUni(command); try { var c=new Copy{tag=(IntPtr)0x44646557,size=(command.Length+1)*2,data=data}; IntPtr result; if(SendMessageTimeout(h,0x4a,IntPtr.Zero,ref c,2,10000,out result)==IntPtr.Zero||result==IntPtr.Zero)throw new Exception("Viewer rejected command"); }finally{Marshal.FreeHGlobal(data);} ShowWindow(h,9);SetForegroundWindow(h);
   }finally{if(locked)mutex.ReleaseMutex();}
  } return 0;
 }catch(Exception e){File.AppendAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"viewer-bridge.log"),DateTime.Now+" "+e+Environment.NewLine);return 1;} }
}
