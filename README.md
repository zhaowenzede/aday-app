# a day · Android 壳工程

把网页版「a day」包成一个真正的安卓 App：独立图标、全屏、没有地址栏、完全离线。

网页文件全部在 `app/src/main/assets/web/` 里，App 用 `file:///android_asset` 加载本地页面，所以：

- 不需要网络，也不需要 HTTPS
- 不依赖华为浏览器 / Chrome / 谷歌服务
- 数据存在这个 App 自己的存储里（`localStorage`）

---

## 一、出 APK（推荐：GitHub 自动编译，不用装开发环境）

### 1. 建仓库

打开 <https://github.com/new>，填个名字（比如 `aday-app`），选 **Public**，创建。

### 2. 上传这个文件夹里的全部内容

在仓库页面点 **Add file → Upload files**，把这个 `android-app` 文件夹里的东西全部拖进去（`app/`、`build.gradle`、`settings.gradle`、`gradle.properties`、`sync-web.cmd`、`.gitignore`）。

> ⚠️ Windows 默认隐藏以点开头的文件夹。如果拖拽上传后 Actions 没反应，
> 说明 `.github` 没传上去 —— 用 **Add file → Create new file**，
> 文件名填 `.github/workflows/build-apk.yml`，把下面的内容粘进去：

```yaml
name: Build APK
on:
  push:
  workflow_dispatch:
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'
      - uses: android-actions/setup-android@v3
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'
      - run: gradle assembleDebug --no-daemon
      - uses: actions/upload-artifact@v4
        with:
          name: a-day-apk
          path: app/build/outputs/apk/debug/*.apk
          if-no-files-found: error
```

### 3. 等它编译

点仓库顶部的 **Actions** 标签，会看到一个叫 “Build APK” 的任务在跑，大约 3–5 分钟。

### 4. 下载 APK

任务跑完（绿勾）→ 点进去 → 页面底部 **Artifacts** → 下载 `a-day-apk.zip` → 解压得到 `app-debug.apk`。

### 5. 装到手机

把 `app-debug.apk` 传到手机（微信文件传输助手 / 数据线 / 网盘都行），点开安装。

华为会提示「外部来源应用」——允许一次即可：设置 → 安全 → 更多安全设置 → 安装外部来源应用 → 找到你用的文件管理器 / 浏览器，打开开关。

---

## 二、本地编译（可选，需要 Android Studio）

装 [Android Studio](https://developer.android.com/studio)，`File → Open` 选中这个 `android-app` 文件夹，
等 Gradle 同步完，点绿色三角运行，或 `Build → Build Bundle(s)/APK(s) → Build APK(s)`。

---

## 三、改了网页之后怎么办

网页在 `a-day` 文件夹里，改了以后要同步进 APK 工程：

1. 双击 `sync-web.cmd`（把 `../a-day` 的 8 个文件复制到 `app/src/main/assets/web/`）
2. 重新走一遍上面的编译流程

APK 里的网页是**打包死的**，不像网页版刷新就更新，所以每次改完都要重新打包。

---

## 四、数据须知

- 数据存在 App 自己的存储里，**卸载 App 就会清空**
- 定期用「数据 → 导出 JSON」备份，文件会保存到系统「下载 / a day」目录
- 换手机 / 重装后，用「导入 JSON」恢复

---

## 五、目录说明

```
android-app/
├── app/
│   ├── build.gradle                 应用配置（包名、版本、SDK 版本）
│   └── src/main/
│       ├── AndroidManifest.xml      清单：图标、主题、启动页
│       ├── java/com/aday/app/
│       │   └── MainActivity.java    WebView 外壳 + 导出/导入桥接
│       ├── assets/web/              网页本体（打包进 APK）
│       └── res/                     图标、名称、主题色
├── build.gradle / settings.gradle / gradle.properties
├── .github/workflows/build-apk.yml  自动编译配置
├── sync-web.cmd                     网页 → APK 的同步脚本
└── README.md
```
