$ErrorActionPreference = 'Stop'

$name = '__ADDON_NAME__'
$version = '__ADDON_VERSION__'
$source = Join-Path $PSScriptRoot 'app'

if (-not (Test-Path -LiteralPath $source)) {
    throw "未找到 app 目录。请先完整解压发布包再运行安装脚本。"
}

$addonsDir = Join-Path $env:APPDATA 'kingsoft\wps\jsaddons'
$targetDir = Join-Path $addonsDir "${name}_${version}"
New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
Copy-Item -Path (Join-Path $source '*') -Destination $targetDir -Recurse -Force

$publishPath = Join-Path $addonsDir 'publish.xml'
$doc = New-Object System.Xml.XmlDocument
$backupPath = ''
if (Test-Path -LiteralPath $publishPath) {
    $backupPath = "$publishPath.bak-" + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Copy-Item -LiteralPath $publishPath -Destination $backupPath -Force
    try {
        $doc.Load($publishPath)
    }
    catch {
        throw "publish.xml 解析失败，未修改现有文件。备份位于：$backupPath。错误：$($_.Exception.Message)"
    }
}
else {
    $doc.LoadXml('<jsplugins></jsplugins>')
}

if ($doc.DocumentElement.Name -ne 'jsplugins') {
    throw "publish.xml 的根节点不是 jsplugins，未修改现有文件。备份位于：$backupPath"
}

# 只替换本加载项的登记，保留用户已有的其他 WPS 加载项。
$nodes = @($doc.DocumentElement.SelectNodes("*[@name='$name']"))
foreach ($node in $nodes) {
    [void]$doc.DocumentElement.RemoveChild($node)
}

$entry = $doc.CreateElement('jsplugin')
$attributes = @{
    name         = $name
    type         = 'wpp'
    url          = "${name}_${version}"
    version      = $version
    enable       = 'enable_dev'
    install      = 'null'
    customDomain = ''
}
foreach ($key in $attributes.Keys) {
    [void]$entry.SetAttribute($key, [string]$attributes[$key])
}
[void]$doc.DocumentElement.AppendChild($entry)

$settings = New-Object System.Xml.XmlWriterSettings
$settings.Indent = $true
$settings.Encoding = New-Object System.Text.UTF8Encoding($false)
$writer = [System.Xml.XmlWriter]::Create($publishPath, $settings)
try {
    $doc.Save($writer)
}
finally {
    $writer.Close()
}

Write-Host "安装完成：$targetDir"
Write-Host "加载项登记文件：$publishPath"
if ($backupPath) {
    Write-Host "原 publish.xml 已备份为：$backupPath"
}
Write-Host "请完全退出并重新打开 WPS 演示；如出现“是否信任并安装第三方 WPS 加载项”的提示，请选择允许/信任。"
Write-Host "启动后等待几秒，在“图元吸附”选项卡中点击“打开吸附画板”。"
