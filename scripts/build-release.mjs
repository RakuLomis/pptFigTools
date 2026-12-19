import { execFileSync, execSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const addonName = String(pkg.name);
const version = String(pkg.version);

execSync('npm run build', { cwd: root, stdio: 'inherit' });

const stageRoot = mkdtempSync(join(tmpdir(), 'pptFigTools-release-'));
const addonDir = join(stageRoot, 'pptFigTools');
mkdirSync(addonDir, { recursive: true });
cpSync(join(root, 'dist'), join(addonDir, 'app'), { recursive: true });

const installScript = readFileSync(join(root, 'scripts', 'install.ps1'), 'utf8')
  .replaceAll('__ADDON_NAME__', addonName)
  .replaceAll('__ADDON_VERSION__', version);
// Windows PowerShell 5.1（powershell.exe）会按 ANSI 读取无 BOM 的 UTF-8 脚本，
// 中文字符串会导致语法解析失败；发布包内的脚本需要显式写入 UTF-8 BOM。
writeFileSync(join(addonDir, 'install.ps1'), `\uFEFF${installScript}`, 'utf8');
cpSync(join(root, 'scripts', 'install.cmd'), join(addonDir, 'install.cmd'));

const readme = [
  `${addonName} ${version} — WPS 演示加载项`,
  '',
  '安装：',
  '  1. 先完全退出 WPS（包括托盘中的后台进程）。',
  '  2. 解压本发布包。',
  '  3. 双击 install.cmd（会调用同目录的 install.ps1）。',
  '  4. 安装脚本会把加载项复制到 %APPDATA%\\kingsoft\\wps\\jsaddons，',
  '     并只替换 publish.xml 中 name="pptFigTools" 的登记，其他加载项不受影响；',
  '     原 publish.xml 会先备份为 publish.xml.bak-时间戳。',
  '  5. 启动 WPS 演示。若出现“是否信任并安装第三方 WPS 加载项”，请选择允许/信任；',
  '     等待片刻，打开“图元吸附”选项卡，点击“打开吸附画板”。',
  '',
  '注意：吸附发生在加载项自己的画板里，而不是 WPS 原生绘图画布。',
  '画板内的圆和线段可以框选、移动和调整端点；已有原生圆仅作为参照。',
  '',
  '当前只支持 Windows 版 WPS；PowerPoint 不在首期范围内。',
].join('\r\n');
writeFileSync(join(addonDir, 'README.txt'), readme, 'utf8');

const releaseDir = join(root, 'release');
mkdirSync(releaseDir, { recursive: true });
const zipPath = join(releaseDir, `${addonName}-${version}-win.zip`);
rmSync(zipPath, { force: true });

if (process.platform !== 'win32') {
  throw new Error('The installer packaging script currently supports Windows only.');
}

const powershell = (value) => value.replaceAll("'", "''");
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    `Compress-Archive -LiteralPath '${powershell(addonDir)}' -DestinationPath '${powershell(zipPath)}' -Force`,
  ],
  { stdio: 'inherit' },
);

rmSync(stageRoot, { recursive: true, force: true });
console.log(`Created release archive: ${zipPath}`);
