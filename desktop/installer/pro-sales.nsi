; PRO SALES - مثبّت Windows مخصّص (NSIS)
; يُبنى في CI بعد إنتاج مجلد win-unpacked عبر electron-builder (target: dir).
; المتغيرات تُمرَّر من سطر الأوامر: SRCDIR و OUTFILE و APPVERSION.
;
; ملاحظة تصميمية: الصفحات الأربع المخصّصة (شاشة البداية، الانتهاء، الشرائح، شاشة الإطلاق)
; تُبنى بـ nsDialogs. صفحة التثبيت تستخدم صفحة NSIS الأصلية مع سطر متحرّك فوق شريط التقدّم.
Unicode true
ManifestDPIAware true
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "WinMessages.nsh"

!ifndef SRCDIR
  !error "SRCDIR is required"
!endif
!ifndef OUTFILE
  !define OUTFILE "PRO-SALES-setup-x64.exe"
!endif
!ifndef APPVERSION
  !define APPVERSION "0.0.0"
!endif

!define APPNAME "PRO SALES"
!define APPEXE "PRO SALES.exe"
!define APPID "com.cashyou.pos"
!define PUBLISHER "م / وائل الجمال"
!define FOOTER "${APPNAME} ${APPVERSION}   |   تنفيذ م / وائل الجمال   |   01222355769"

; حجم النافذة بالبكسل (أكبر من الافتراضي) وزوايا مستديرة
!define WIN_W 760
!define WIN_H 540
!define WIN_RADIUS 28
; نفس الحجم بوحدات الحوار (DU) لتخطيط nsDialogs
!define DU_W 447
!define DU_H 270

Name "${APPNAME}"
Caption "${APPNAME} ${APPVERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails nevershow
ShowUninstDetails nevershow
Icon "..\assets\icon.ico"
UninstallIcon "..\assets\icon.ico"
BrandingText " "
BGGradient 0B1B2E 16325A
InstallColors FFFFFF 0B1B2E

Var FontText
Var FontTitle
Var FontSmall
Var Ctl
Var Img1
Var Img2
Var Img3
Var Img4
Var SlideIndex
Var SlideTitle
Var SlideDesc
Var SplashBar
Var SplashValue
Var TickerHwnd
Var TickerIndex
Var TickerFunc
Var RectPtr
Var RectL
Var RectT
Var RectR
Var RectB

; الترتيب: شاشة بداية ← التثبيت ← الانتهاء ← الشرائح ← شاشة الإطلاق
Page custom PageSplash1
Page instfiles "" InstFilesShow
Page custom PageFinish
Page custom PageSlides
Page custom PageSplash2

Function .onInit
  InitPluginsDir
  File /oname=$PLUGINSDIR\Cairo-Regular.ttf "fonts\Cairo-Regular.ttf"
  File /oname=$PLUGINSDIR\Cairo-Bold.ttf "fonts\Cairo-Bold.ttf"
  File /oname=$PLUGINSDIR\splash-1.bmp "art\splash-1.bmp"
  File /oname=$PLUGINSDIR\splash-2.bmp "art\splash-2.bmp"
  File /oname=$PLUGINSDIR\slide-1.bmp "art\slide-1.bmp"
  File /oname=$PLUGINSDIR\slide-2.bmp "art\slide-2.bmp"
  File /oname=$PLUGINSDIR\slide-3.bmp "art\slide-3.bmp"
  File /oname=$PLUGINSDIR\slide-4.bmp "art\slide-4.bmp"
  ; تحميل خط Cairo للمثبّت حتى لو لم يكن مثبّتاً على الجهاز
  System::Call 'gdi32::AddFontResourceExW(t "$PLUGINSDIR\Cairo-Regular.ttf", i 0x10, i 0) i .r0'
  System::Call 'gdi32::AddFontResourceExW(t "$PLUGINSDIR\Cairo-Bold.ttf", i 0x10, i 0) i .r0'
  ; الخطوط: نص عادي (-18)، عنوان (-30 عريض)، تذييل صغير (-14)
  System::Call 'gdi32::CreateFontW(i -18, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 178, i 0, i 0, i 5, i 0, t "Cairo") p .r1'
  System::Call 'gdi32::CreateFontW(i -30, i 0, i 0, i 0, i 700, i 0, i 0, i 0, i 178, i 0, i 0, i 5, i 0, t "Cairo") p .r2'
  System::Call 'gdi32::CreateFontW(i -14, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 178, i 0, i 0, i 5, i 0, t "Cairo") p .r3'
  StrCpy $FontText $1
  StrCpy $FontTitle $2
  StrCpy $FontSmall $3
FunctionEnd

Function .onGUIInit
  ; نافذة أكبر، وزوايا مستديرة (أسلوب Windows 11)
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i 0, i 0, i ${WIN_W}, i ${WIN_H}, i 0x0006)'
  System::Call 'gdi32::CreateRoundRectRgn(i 0, i 0, i ${WIN_W}, i ${WIN_H}, i ${WIN_RADIUS}, i ${WIN_RADIUS}) p .r0'
  System::Call 'user32::SetWindowRgn(p $HWNDPARENT, p r0, i 1)'
FunctionEnd

!macro HideFrameButtons
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
!macroend

!macro Footer
  ${NSD_CreateLabel} 0 254 ${DU_W} 11 "${FOOTER}"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontSmall 1
  SetCtlColors $Ctl 9FB3C8 08111F
!macroend

; ---- شاشة 1: صورة البداية (تنتقل تلقائياً بعد ثانيتين ونصف) ----
Function PageSplash1
  !insertmacro HideFrameButtons
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateBitmap} 0 0 ${DU_W} 250 ""
  Pop $Ctl
  ${NSD_SetImage} $Ctl "$PLUGINSDIR\splash-1.bmp" 1
  ${NSD_CreateLabel} 0 236 ${DU_W} 12 "جارٍ تجهيز المثبّت..."
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  SetCtlColors $Ctl FFFFFF transparent
  ${NSD_CreateTimer} OnSplash1Done 2500
  nsDialogs::Show
FunctionEnd

Function OnSplash1Done
  ${NSD_KillTimer} OnSplash1Done
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; ---- صفحة التثبيت: سطر متحرّك فوق شريط التقدّم يُظهر أن المثبّت لم يتجمّد ----
Function InstFilesShow
  ; أزرار التنقّل تُعاد إلى موضع الحجم الجديد
  GetDlgItem $0 $HWNDPARENT 1
  System::Call 'user32::MoveWindow(p r0, i 530, i 470, i 110, i 34, i 1)'
  GetDlgItem $0 $HWNDPARENT 2
  System::Call 'user32::MoveWindow(p r0, i 650, i 470, i 90, i 34, i 1)'

  ; موضع شريط التقدّم (المعرّف 1004) بإحداثيات العميل
  GetDlgItem $0 $HWNDPARENT 1004
  System::Call "*(i,i,i,i) p .RectPtr"
  System::Call 'user32::GetWindowRect(p r0, p $RectPtr)'
  System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p $RectPtr, i 2)'
  System::Call "*$RectPtr(i .RectL, i .RectT, i .RectR, i .RectB)"
  System::Free $RectPtr
  ; RectB يصبح y للسطر (فوق الشريط بـ 30 بكسل)، و RectR يصبح العرض
  IntOp $RectB $RectT - 30
  IntOp $RectR $RectR - $RectL

  ; السطر: فوق الشريط بـ 30 بكسل، بعرض الشريط
  System::Call 'user32::CreateWindowExW(i 0, t "STATIC", t "جارٍ التثبيت... المثبّت يعمل بشكل طبيعي", i 0x50000000, i $RectL, i $RectB, i $RectR, i 22, p $HWNDPARENT, p 0, p 0, p 0) p .TickerHwnd'
  SendMessage $TickerHwnd ${WM_SETFONT} $FontText 1
  StrCpy $TickerIndex 0
  GetFunctionAddress $TickerFunc OnTickerTick
  System::Call 'user32::SetTimer(p $HWNDPARENT, i 4242, i 900, p $TickerFunc)'
FunctionEnd

Function OnTickerTick
  IntOp $TickerIndex $TickerIndex + 1
  IntOp $0 $TickerIndex % 4
  ${If} $0 == 0
    SendMessage $TickerHwnd ${WM_SETTEXT} 0 "STR:جارٍ التثبيت... المثبّت يعمل بشكل طبيعي"
  ${ElseIf} $0 == 1
    SendMessage $TickerHwnd ${WM_SETTEXT} 0 "STR:جارٍ نسخ الملفات... لا تُغلق المثبّت"
  ${ElseIf} $0 == 2
    SendMessage $TickerHwnd ${WM_SETTEXT} 0 "STR:جارٍ تجهيز الاختصارات وتسجيل البرنامج"
  ${Else}
    SendMessage $TickerHwnd ${WM_SETTEXT} 0 "STR:قد تستغرق العملية دقيقة، شكراً لصبرك"
  ${EndIf}
FunctionEnd

; ---- صفحة الانتهاء ----
Function PageFinish
  !insertmacro HideFrameButtons
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 24 55 400 25 "اكتمل التثبيت بنجاح"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontTitle 1
  SetCtlColors $Ctl FFFFFF transparent
  ${NSD_CreateLabel} 24 88 400 30 "تعرّف على ${APPNAME} في الشرائح التالية، ثم ابدأ العمل مباشرة."
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  SetCtlColors $Ctl C9D6E4 transparent
  ${NSD_CreateButton} 306 215 118 20 "نكست"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnFinishNext
  !insertmacro Footer
  nsDialogs::Show
FunctionEnd

Function OnFinishNext
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; ---- الشرائح الأربع ----
Function PageSlides
  !insertmacro HideFrameButtons
  StrCpy $SlideIndex 0
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateBitmap} 24 55 200 120 ""
  Pop $Img1
  ${NSD_SetImage} $Img1 "$PLUGINSDIR\slide-1.bmp" 1
  ${NSD_CreateBitmap} 24 55 200 120 ""
  Pop $Img2
  ${NSD_SetImage} $Img2 "$PLUGINSDIR\slide-2.bmp" 1
  ${NSD_CreateBitmap} 24 55 200 120 ""
  Pop $Img3
  ${NSD_SetImage} $Img3 "$PLUGINSDIR\slide-3.bmp" 1
  ${NSD_CreateBitmap} 24 55 200 120 ""
  Pop $Img4
  ${NSD_SetImage} $Img4 "$PLUGINSDIR\slide-4.bmp" 1
  ${NSD_CreateLabel} 241 60 188 20 ""
  Pop $SlideTitle
  SendMessage $SlideTitle ${WM_SETFONT} $FontTitle 1
  SetCtlColors $SlideTitle FFFFFF transparent
  ${NSD_CreateLabel} 241 88 188 75 ""
  Pop $SlideDesc
  SendMessage $SlideDesc ${WM_SETFONT} $FontText 1
  SetCtlColors $SlideDesc C9D6E4 transparent
  ${NSD_CreateButton} 24 215 100 20 "تخطّى الكل"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnSlideSkip
  ${NSD_CreateButton} 324 215 100 20 "نكست"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnSlideNext
  Call ShowSlide
  !insertmacro Footer
  nsDialogs::Show
FunctionEnd

Function ShowSlide
  ShowWindow $Img1 ${SW_HIDE}
  ShowWindow $Img2 ${SW_HIDE}
  ShowWindow $Img3 ${SW_HIDE}
  ShowWindow $Img4 ${SW_HIDE}
  ${If} $SlideIndex == 0
    ShowWindow $Img1 ${SW_SHOW}
    ${NSD_SetText} $SlideTitle "منتجات تُباع بسرعة"
    ${NSD_SetText} $SlideDesc "نقطة بيع سريعة: فاتورة بلمسة، ومعاينة إيصال حراري وA4، ودرج كاش."
  ${ElseIf} $SlideIndex == 1
    ShowWindow $Img2 ${SW_SHOW}
    ${NSD_SetText} $SlideTitle "مخزون تحت السيطرة"
    ${NSD_SetText} $SlideDesc "أصناف ووحدات وتشغيلات، وباركود، وجلسات جرد قبل الاعتماد."
  ${ElseIf} $SlideIndex == 2
    ShowWindow $Img3 ${SW_SHOW}
    ${NSD_SetText} $SlideTitle "قرارات بأرقام واضحة"
    ${NSD_SetText} $SlideDesc "تقارير المبيعات والأرباح والمصروفات، مع تصدير Excel."
  ${Else}
    ShowWindow $Img4 ${SW_SHOW}
    ${NSD_SetText} $SlideTitle "بياناتك آمنة"
    ${NSD_SetText} $SlideDesc "نسخ احتياطي تلقائي مع اختبار استعادة، وصلاحيات لكل مستخدم."
  ${EndIf}
FunctionEnd

Function OnSlideNext
  IntOp $SlideIndex $SlideIndex + 1
  ${If} $SlideIndex > 3
    Call OnSlideSkip
    Return
  ${EndIf}
  Call ShowSlide
FunctionEnd

Function OnSlideSkip
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; ---- شاشة الإطلاق: شريط تقدّم ثم فتح البرنامج ----
Function PageSplash2
  !insertmacro HideFrameButtons
  StrCpy $SplashValue 0
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateBitmap} 0 0 ${DU_W} 250 ""
  Pop $Ctl
  ${NSD_SetImage} $Ctl "$PLUGINSDIR\splash-2.bmp" 1
  nsDialogs::CreateControl "msctls_progress32" 0x50000001 0 100 243 247 6
  Pop $SplashBar
  SendMessage $SplashBar 0x406 0 100
  ${NSD_CreateTimer} OnSplash2Tick 40
  nsDialogs::Show
FunctionEnd

Function OnSplash2Tick
  IntOp $SplashValue $SplashValue + 3
  SendMessage $SplashBar 0x402 $SplashValue 0
  ${If} $SplashValue >= 100
    ${NSD_KillTimer} OnSplash2Tick
    Exec '"$INSTDIR\${APPEXE}"'
    Quit
  ${EndIf}
FunctionEnd

Function .onInstSuccess
  ; إيقاف السطر المتحرّك بعد انتهاء النسخ
  System::Call 'user32::KillTimer(p $HWNDPARENT, i 4242)'
FunctionEnd

; ---- قسم التثبيت ----
Section "Install"
  SetOutPath "$INSTDIR"
  DetailPrint "جارٍ نسخ الملفات..."
  File /r "${SRCDIR}\*.*"
  DetailPrint "جارٍ إنشاء الاختصارات وتسجيل البرنامج..."
  WriteUninstaller "$INSTDIR\Uninstall ${APPNAME}.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortCut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${APPEXE}"
  CreateShortCut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "DisplayIcon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "UninstallString" '"$INSTDIR\Uninstall ${APPNAME}.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}" "NoRepair" 1
SectionEnd

Section "un.Uninstall"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"
  RMDir /r "$INSTDIR"
SectionEnd
