# 秋招投递罗盘（Offer Compass）

一个用于记录投递计划、投递进度、面试环节、简历和统计分析的纯前端应用。

## 运行环境

请准备：

- Windows 10 或 Windows 11
- Node.js 20 LTS 或更新的 LTS 版本
- npm（安装 Node.js 时会自动安装）
- Chrome 或 Edge 浏览器

项目不需要后端、数据库、Docker 或其他服务。

## 一、安装 Node.js

1. 打开 [Node.js 官网](https://nodejs.org/)。
2. 下载并安装 **LTS** 版本。
3. 安装时保持默认选项，确保勾选添加到 `PATH`。
4. 安装完成后，关闭并重新打开 PowerShell。
5. 在 PowerShell 中执行：

```powershell
node -v
npm -v
```

两条命令都能输出版本号即表示安装成功。建议 Node.js 版本不低于 20。

## 二、获取并解压项目

如果收到的是 ZIP 压缩包：

1. 右键 ZIP 文件，选择“全部解压”。
2. 建议解压到简单的英文路径，例如：

```text
D:\projects\offer_compass
```

避免直接在 ZIP 压缩包内部运行，也尽量避免过长路径。

## 三、打开 PowerShell 并进入项目目录

在资源管理器中打开项目文件夹，确认该文件夹里能看到 `package.json`。

点击地址栏，输入 `powershell` 后按 Enter；或者手动执行：

```powershell
cd D:\projects\offer_compass
```

如果路径包含空格，需要加引号：

```powershell
cd "D:\My Projects\offer_compass"
```

## 四、安装依赖

首次运行时，在项目目录执行：

```powershell
npm install
```

等待命令结束。安装成功后，项目目录中会出现 `node_modules` 文件夹。

项目已配置 npm 镜像。如果当前网络无法访问该镜像，可以临时改用 npm 官方源：

```powershell
npm install --registry=https://registry.npmjs.org
```

## 五、启动项目

执行：

```powershell
npm run dev
```

看到类似以下内容即表示启动成功：

```text
Project is running at:
Loopback: http://localhost:3015/
compiled successfully
```

然后在 Chrome 或 Edge 中打开：

```text
http://localhost:3015/
```

不要关闭正在运行 `npm run dev` 的 PowerShell 窗口，否则项目会停止。

## 六、停止项目

回到运行项目的 PowerShell 窗口，按：

```text
Ctrl + C
```

如果出现确认提示，输入 `Y` 后按 Enter。

## 以后再次启动

依赖已经安装后，不需要重复执行 `npm install`。只需：

```powershell
cd D:\projects\offer_compass
npm run dev
```

然后打开 `http://localhost:3015/`。

## 可选：检查和构建

检查 TypeScript 类型：

```powershell
npm run typecheck
```

生成生产构建：

```powershell
npm run build
```

构建结果会生成在 `dist` 文件夹中。注意：不要直接双击 `dist\index.html` 运行；日常使用请执行 `npm run dev`。

## 数据保存位置

这是纯本地应用，数据不会上传到服务器：

- 投递列表、投递计划、环节安排等保存在当前浏览器的 Local Storage。
- 简历 PDF 保存在当前浏览器的 IndexedDB。
- 数据与浏览器、Windows 用户和访问地址绑定。

因此：

- 请固定使用同一个浏览器和 `http://localhost:3015/`。
- 不要使用无痕模式。
- 清理浏览器站点数据、换浏览器、换电脑或更换端口都会看不到原数据。
- 建议定期点击侧边栏底部的“备份全部数据”，保存 ZIP 备份文件。

## 常见问题

### 1. 提示 `node` 或 `npm` 不是命令

Node.js 没有正确安装或 PowerShell 没有刷新环境变量。

处理方法：

1. 重新安装 Node.js LTS。
2. 关闭所有 PowerShell 窗口后重新打开。
3. 再执行 `node -v` 和 `npm -v`。

### 2. `npm install` 下载失败

先检查网络，然后重试：

```powershell
npm install
```

如果镜像不可用，执行：

```powershell
npm install --registry=https://registry.npmjs.org
```

### 3. 端口 3015 被占用

先关闭之前启动的项目窗口。也可以在 PowerShell 中查看占用端口的进程：

```powershell
netstat -ano | findstr :3015
```

输出最后一列是 PID。确认该进程可以关闭后执行：

```powershell
taskkill /PID <PID> /F
```

将 `<PID>` 替换为实际数字，然后重新执行 `npm run dev`。

### 4. 页面打不开

确认：

- PowerShell 中的开发服务器仍在运行。
- 输出中出现 `compiled successfully`。
- 浏览器地址是 `http://localhost:3015/`，不是 `https`。
- Windows 防火墙弹窗出现时，允许 Node.js 在专用网络通信。

### 5. 页面打开但以前的数据不见了

检查是否更换了浏览器、Windows 用户、端口或访问地址。例如以下地址的数据相互独立：

```text
http://localhost:3015/
http://127.0.0.1:3015/
```

请始终使用 `http://localhost:3015/`。
