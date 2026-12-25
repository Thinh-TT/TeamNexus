$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing.Common
$data = Get-Content -Encoding utf8 -Raw "$PSScriptRoot/transcript.json" | ConvertFrom-Json
$colors = @{neutral='#D5DEEF'; dim='#9BAED0'; green='#62E3BF'; violet='#C6ACFF'; aqua='#7CD9FF'; amber='#F8C673'; paper='#F6F9FF'}
function Brush($color) {
    [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($colors[$color]))
}
function Line($x, $y, $text, $color='neutral', $size=40, $bold=$false) {
    $style = if ($bold) { 'Bold' } else { 'Regular' }
    $font = [System.Drawing.Font]::new('Cascadia Mono', $size, $style, 'Pixel')
    $brush = Brush $color
    if ($x + $g.MeasureString($text, $font).Width -gt 1890) { throw 'Line too wide' }
    $g.DrawString($text, $font, $brush, $x, $y)
    $font.Dispose()
    $brush.Dispose()
}
function StartFrame($heading) {
    $script:frame = [System.Drawing.Bitmap]::new(1920,1080)
    $script:g = [System.Drawing.Graphics]::FromImage($frame)
    $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#0C1527'))
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $bar = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#16233A'))
    $g.FillRectangle($bar,0,0,1920,123)
    $bar.Dispose()
    Line 78 36 'TeamNexus' 'paper' 36 $true
    Line 340 39 $heading 'dim' 32
    Line 1600 39 '127.0.0.1' 'dim' 32
}
function EndFrame($name) {
    $frame.Save("$PSScriptRoot/$name.png",[System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $frame.Dispose()
}
function Request($tool) {
    Line 78 192 '❯' 'green' 45
    Line 146 192 'tools/call' 'dim' 45
    Line 450 192 $tool 'aqua' 45 $true
}
function Field($y,$key,$value,$color='paper',$size=40) {
    Line 126 $y ('"' + $key + '":') 'violet' $size
    Line 584 $y ('"' + $value + '"') $color $size
}
StartFrame 'MCP client   /   POST /mcp'
Request 'get_task_detail'
Field 288 'taskRef' $data.read.taskKey 'aqua' 44
Line 78 450 '←  result' 'green' 40 $true
Field 554 'taskKey' $data.read.taskKey 'aqua' 44
Field 648 'title' $data.read.title
Field 742 'board' $data.read.board 'amber' 44
Field 836 'column' $data.read.column
EndFrame '01-read'
StartFrame 'MCP client   /   POST /mcp'
Request 'propose_create_subtasks'
Field 296 'boardRef' $data.arguments.boardRef 'aqua' 40
Field 382 'summary' $data.arguments.summary 'paper' 36
Line 126 490 '"tasks": [' 'violet' 40
Line 192 574 ((ConvertTo-Json $data.arguments.tasks[0] -Compress) + ',') 'paper' 38
Line 192 660 (ConvertTo-Json $data.arguments.tasks[1] -Compress) 'paper' 38
Line 126 746 ']' 'violet' 40
Line 78 885 '→  POST /mcp' 'green' 40 $true
EndFrame '02-propose'
StartFrame 'MCP client   /   POST /mcp'
Line 78 192 '←  result' 'green' 40 $true
Field 300 'board' $data.proposal.board 'aqua' 44
Field 394 'action' $data.proposal.action
Field 488 'status' $data.proposal.status 'amber' 46
Line 126 618 $data.proposal.summary 'neutral' 32
Line 78 800 '❯  tools/call   get_board_overview' 'aqua' 38
Line 126 888 '"totalTasks":' 'violet' 44
Line 584 888 ([string]$data.after.totalTasks) 'amber' 44
EndFrame '03-pending'
if ($data.audit) {
    StartFrame 'Nhật ký kiểm toán MCP   /   GET audit-logs'
    Line 78 188 '←  audit-logs' 'green' 40 $true
    Field 296 'rpcMethod' $data.audit.rpcMethod
    Field 386 'targetName' $data.audit.targetName 'aqua'
    Field 476 'status' $data.audit.status 'green'
    Line 126 566 '"latencyMs":' 'violet' 40
    Line 584 566 ([string]$data.audit.latencyMs) 'paper' 40
    Field 656 'aiActionStatus' $data.audit.aiActionStatus 'amber'
    Field 766 'aiActionLogId' $data.audit.aiActionLogId 'dim' 34
    EndFrame '04-audit'
}
