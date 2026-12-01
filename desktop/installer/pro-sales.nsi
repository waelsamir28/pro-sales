; PRO SALES - مثبّت Windows مخصّص (NSIS)
; يُبنى في CI بعد إنتاج مجلد win-unpacked عبر electron-builder (target: dir).
; المتغيرات تُمرَّر من سطر الأوامر: SRCDIR و OUTFILE و APPVERSION.
;
; ملاحظات على الكتابة (مهمة لتجنّب إغلاق المثبّت فجأة):
;  - مخرجات System::Call تُكتب في سجلات رقمية فقط: .r0 .. .r9 ثم تُنقل إلى متغيّر بـ StrCpy.
;  - قيم الأعداد عشرية (لا 0x) لتعمل مع System وnsDialogs بلا لبس.
;  - كل صفحة مخصّصة لها زر واضح للمتابعة، فلا توجد صفحة بلا مخرج.
;  - سجلّ التشغيل: %TEMP%\pro-sales-setup.log لتشخيص أي توقف.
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
!define CW 760          ; عرض عميل النافذة بالبكسل
!define CH 520          ; ارتفاع عميل النافذة بالبكسل
!define PH 460          ; ارتفاع منطقة المحتوى (فوق شريط الأزرار السفلي)
!define RADIUS 28       ; نصف قطر الزوايا (SetWindowRgn)
!define WS_CHILD_VISIBLE 1342177280   ; WS_CHILD | WS_VISIBLE
!define PBS_SMOOTH_STYLE 1342177281   ; WS_CHILD | WS_VISIBLE | PBS_SMOOTH
!define WM_USER_PBSETPOS 1026         ; PBM_SETPOS
!define WM_USER_PBSETRANGE 1030       ; PBM_SETRANGE32

Name "${APPNAME}"
Caption "${APPNAME} ${APPVERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails nevershow
ShowUninstDetails nevershow
Icon "../assets/icon.ico"
UninstallIcon "../assets/icon.ico"
BrandingText "${FOOTER}"
BGGradient 0B1B2E 16325A
InstallColors FFFFFF 0B1B2E

Var FontText
Var FontTitle
Var FontSmall
Var BaseX
Var BaseY
Var PageHwnd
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
Var RectPtr
Var OuterW
Var OuterH
Var ScreenX
Var ScreenY
Var RoundRgn

; الترتيب: شاشة بداية ← التثبيت ← الانتهاء ← الشرائح ← شاشة الإطلاق
Page custom PageSplash1
Page instfiles
Page custom PageFinish
Page custom PageSlides
Page custom PageSplash2

!macro LOG TEXT
  Push $R9
  FileOpen $R9 "$TEMP\pro-sales-setup.log" a
  FileWrite $R9 "${TEXT}$\r$\n"
  FileClose $R9
  Pop $R9
!macroend

; يحوّل البكسل (x y w h) إلى وحدات حوار في $R0..$R3 حسب خط النظام
!macro DU x y w h
  IntOp $R0 ${x} * 4
  IntOp $R0 $R0 / $BaseX
  IntOp $R1 ${y} * 8
  IntOp $R1 $R1 / $BaseY
  IntOp $R2 ${w} * 4
  IntOp $R2 $R2 / $BaseX
  IntOp $R3 ${h} * 8
  IntOp $R3 $R3 / $BaseY
!macroend

!macro HideFrameButtons
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
!macroend

Function .onInit
  InitPluginsDir
  !insertmacro LOG "=== PRO SALES setup ${APPVERSION} started"
  File /oname=$PLUGINSDIR\Cairo-Regular.ttf "fonts/Cairo-Regular.ttf"
  File /oname=$PLUGINSDIR\Cairo-Bold.ttf "fonts/Cairo-Bold.ttf"
  File /oname=$PLUGINSDIR\splash-1.bmp "art/splash-1.bmp"
  File /oname=$PLUGINSDIR\splash-2.bmp "art/splash-2.bmp"
  File /oname=$PLUGINSDIR\slide-1.bmp "art/slide-1.bmp"
  File /oname=$PLUGINSDIR\slide-2.bmp "art/slide-2.bmp"
  File /oname=$PLUGINSDIR\slide-3.bmp "art/slide-3.bmp"
  File /oname=$PLUGINSDIR\slide-4.bmp "art/slide-4.bmp"
  ; خط Cairo للمثبّت حتى لو لم يكن مثبّتاً على الجهاز (FR_PRIVATE = 16)
  System::Call 'gdi32::AddFontResourceExW(t "$PLUGINSDIR\Cairo-Regular.ttf", i 16, i 0) i .r0'
  System::Call 'gdi32::AddFontResourceExW(t "$PLUGINSDIR\Cairo-Bold.ttf", i 16, i 0) i .r0'
  ; خطوط بحجم ثابت: نص عادي، عنوان عريض، تذييل صغير. (ARABIC_CHARSET = 178، CLEARTYPE = 5)
  System::Call 'gdi32::CreateFontW(i -18, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 178, i 0, i 0, i 5, i 0, t "Cairo") p .r1'
  System::Call 'gdi32::CreateFontW(i -30, i 0, i 0, i 0, i 700, i 0, i 0, i 0, i 178, i 0, i 0, i 5, i 0, t "Cairo") p .r2'
  System::Call 'gdi32::CreateFontW(i -14, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 178, i 0, i 0, i 5, i 0, t "Cairo") p .r3'
  StrCpy $FontText $1
  StrCpy $FontTitle $2
  StrCpy $FontSmall $3
  ; وحدات الحوار للخط الحالي: الكلمة الدنيا = عرض، والكلمة العليا = ارتفاع
  System::Call 'user32::GetDialogBaseUnits() i .r0'
  IntOp $BaseX $0 & 0xFFFF
  IntOp $BaseY $0 >> 16
  !insertmacro LOG "base units set"
FunctionEnd

Function .onGUIInit
  ; النافذة بحجم عميل CW×CH بالضبط، في منتصف الشاشة، بزوايا مستديرة
  System::Call "*(i,i,i,i) p .r9"
  StrCpy $RectPtr $9
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, p $RectPtr)'
  System::Call "*$RectPtr(i .r2, i .r3, i .r4, i .r5)"
  IntOp $OuterW $4 - $2
  IntOp $OuterH $5 - $3
  System::Call 'user32::GetClientRect(p $HWNDPARENT, p $RectPtr)'
  System::Call "*$RectPtr(i .r2, i .r3, i .r4, i .r5)"
  ; الإطار = النافذة الكاملة - منطقة العميل
  IntOp $OuterW $OuterW - $4
  IntOp $OuterH $OuterH - $5
  IntOp $OuterW $OuterW + ${CW}
  IntOp $OuterH $OuterH + ${CH}
  System::Free $RectPtr
  System::Call 'user32::GetSystemMetrics(i 0) i .r5'
  System::Call 'user32::GetSystemMetrics(i 1) i .r6'
  IntOp $ScreenX $5 - $OuterW
  IntOp $ScreenX $ScreenX / 2
  IntOp $ScreenY $6 - $OuterH
  IntOp $ScreenY $ScreenY / 2
  ; SWP_NOZORDER = 4
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i $ScreenX, i $ScreenY, i $OuterW, i $OuterH, i 4)'
  System::Call 'gdi32::CreateRoundRectRgn(i 0, i 0, i $OuterW, i $OuterH, i ${RADIUS}, i ${RADIUS}) p .r7'
  StrCpy $RoundRgn $7
  System::Call 'user32::SetWindowRgn(p $HWNDPARENT, p $RoundRgn, i 1)'
  !insertmacro LOG "window centered"
FunctionEnd

; ينشئ حوار الصفحة بحجم منطقة المحتوى
Function NewPage
  nsDialogs::Create 1018
  Pop $PageHwnd
  System::Call 'user32::MoveWindow(p $PageHwnd, i 0, i 0, i ${CW}, i ${PH}, i 1)'
FunctionEnd

Function .onInstFailed
  !insertmacro LOG "install FAILED"
FunctionEnd

Function .onUserAbort
  !insertmacro LOG "user abort (cancel)"
FunctionEnd

; ---- شاشة 1: صورة البداية (تنتقل تلقائياً، وزر متابعة دائماً) ----
Function PageSplash1
  !insertmacro LOG "page splash1"
  !insertmacro HideFrameButtons
  Call NewPage
  !insertmacro DU 0 0 ${CW} 400
  ${NSD_CreateBitmap} $R0 $R1 $R2 $R3 ""
  Pop $Ctl
  ${NSD_SetImage} $Ctl "$PLUGINSDIR\splash-1.bmp" $R9
  !insertmacro DU 250 412 260 22
  ${NSD_CreateLabel} $R0 $R1 $R2 $R3 "جارٍ تجهيز المثبّت..."
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  SetCtlColors $Ctl FFFFFF transparent
  !insertmacro DU 300 432 160 30
  ${NSD_CreateButton} $R0 $R1 $R2 $R3 "متابعة"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnSplash1Next
  ${NSD_CreateTimer} OnSplash1Done 2500
  nsDialogs::Show
  ${NSD_KillTimer} OnSplash1Done
FunctionEnd

Function OnSplash1Done
  ${NSD_KillTimer} OnSplash1Done
  !insertmacro LOG "splash1 timer: next"
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

Function OnSplash1Next
  !insertmacro LOG "splash1 button: next"
  ${NSD_KillTimer} OnSplash1Done
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; ---- الانتهاء ----
Function PageFinish
  !insertmacro LOG "page finish"
  !insertmacro HideFrameButtons
  Call NewPage
  !insertmacro DU 40 70 680 36
  ${NSD_CreateLabel} $R0 $R1 $R2 $R3 "اكتمل التثبيت بنجاح"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontTitle 1
  SetCtlColors $Ctl FFFFFF transparent
  !insertmacro DU 40 120 680 60
  ${NSD_CreateLabel} $R0 $R1 $R2 $R3 "تعرّف على ${APPNAME} في الشرائح التالية، ثم ابدأ العمل مباشرة."
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  SetCtlColors $Ctl C9D6E4 transparent
  !insertmacro DU 600 380 120 36
  ${NSD_CreateButton} $R0 $R1 $R2 $R3 "التالي"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnFinishNext
  nsDialogs::Show
FunctionEnd

Function OnFinishNext
  !insertmacro LOG "finish: next"
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; ---- الشرائح الأربع ----
Function PageSlides
  !insertmacro LOG "page slides"
  !insertmacro HideFrameButtons
  StrCpy $SlideIndex 0
  Call NewPage
  !insertmacro DU 40 70 340 240
  ${NSD_CreateBitmap} $R0 $R1 $R2 $R3 ""
  Pop $Img1
  ${NSD_SetImage} $Img1 "$PLUGINSDIR\slide-1.bmp" $R9
  ${NSD_CreateBitmap} $R0 $R1 $R2 $R3 ""
  Pop $Img2
  ${NSD_SetImage} $Img2 "$PLUGINSDIR\slide-2.bmp" $R9
  ${NSD_CreateBitmap} $R0 $R1 $R2 $R3 ""
  Pop $Img3
  ${NSD_SetImage} $Img3 "$PLUGINSDIR\slide-3.bmp" $R9
  ${NSD_CreateBitmap} $R0 $R1 $R2 $R3 ""
  Pop $Img4
  ${NSD_SetImage} $Img4 "$PLUGINSDIR\slide-4.bmp" $R9
  !insertmacro DU 410 90 310 30
  ${NSD_CreateLabel} $R0 $R1 $R2 $R3 ""
  Pop $SlideTitle
  SendMessage $SlideTitle ${WM_SETFONT} $FontTitle 1
  SetCtlColors $SlideTitle FFFFFF transparent
  !insertmacro DU 410 130 310 130
  ${NSD_CreateLabel} $R0 $R1 $R2 $R3 ""
  Pop $SlideDesc
  SendMessage $SlideDesc ${WM_SETFONT} $FontText 1
  SetCtlColors $SlideDesc C9D6E4 transparent
  !insertmacro DU 40 340 160 40
  ${NSD_CreateButton} $R0 $R1 $R2 $R3 "تخطّى الكل"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnSlideSkip
  !insertmacro DU 570 340 150 40
  ${NSD_CreateButton} $R0 $R1 $R2 $R3 "التالي"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnSlideNext
  Call ShowSlide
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
  !insertmacro LOG "slide shown"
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
  !insertmacro LOG "slides: next/skip to splash2"
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; ---- شاشة الإطلاق: شريط تقدّم ثم فتح البرنامج ----
Function PageSplash2
  !insertmacro LOG "page splash2"
  !insertmacro HideFrameButtons
  StrCpy $SplashValue 0
  Call NewPage
  !insertmacro DU 0 0 ${CW} 400
  ${NSD_CreateBitmap} $R0 $R1 $R2 $R3 ""
  Pop $Ctl
  ${NSD_SetImage} $Ctl "$PLUGINSDIR\splash-2.bmp" $R9
  !insertmacro DU 180 412 400 8
  nsDialogs::CreateControl "msctls_progress32" ${PBS_SMOOTH_STYLE} 0 $R0 $R1 $R2 $R3
  Pop $SplashBar
  SendMessage $SplashBar ${WM_USER_PBSETRANGE} 0 100
  !insertmacro DU 300 432 160 30
  ${NSD_CreateButton} $R0 $R1 $R2 $R3 "فتح البرنامج"
  Pop $Ctl
  SendMessage $Ctl ${WM_SETFONT} $FontText 1
  ${NSD_OnClick} $Ctl OnSplash2Launch
  ${NSD_CreateTimer} OnSplash2Tick 40
  nsDialogs::Show
  ${NSD_KillTimer} OnSplash2Tick
FunctionEnd

Function OnSplash2Tick
  IntOp $SplashValue $SplashValue + 3
  SendMessage $SplashBar ${WM_USER_PBSETPOS} $SplashValue 0
  ${If} $SplashValue >= 100
    ${NSD_KillTimer} OnSplash2Tick
    Call OnSplash2Launch
  ${EndIf}
FunctionEnd

Function OnSplash2Launch
  ${NSD_KillTimer} OnSplash2Tick
  !insertmacro LOG "launching app"
  Exec '"$INSTDIR\${APPEXE}"'
  Quit
FunctionEnd

; ---- قسم التثبيت ----
Section "Install"
  !insertmacro LOG "section install: start"
  SetOutPath "$INSTDIR"
  DetailPrint "جارٍ نسخ الملفات..."
  File /r "${SRCDIR}/*.*"
  !insertmacro LOG "section install: files copied"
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
  !insertmacro LOG "section install: done"
SectionEnd

Section "un.Uninstall"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"
  RMDir /r "$INSTDIR"
SectionEnd
