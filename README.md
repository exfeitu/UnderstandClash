# Clash 与真实网络 3D 实验室

一套以「真实数据包全生命周期」为核心的交互式网络教学与可视化平台，将 **3D 地球仪跨洋拓扑透视**、**2D 双网卡与 Clash 抓包实验台**、**32 节点知识依赖图谱** 与 **AI 导师费曼自检闭环** 整合在统一工作台中。

## 核心功能模块

1. **逐跳工作台**

   学习、探索、实验共享同一份模拟数据。顶部路径可直接跳转，也可以用左右方向键、右键菜单或自动演示。
   - **学习**模式默认打开。左侧显示数据包，右侧解释当前步骤。悬停字节或字段可联动对照，点击可固定选择。
   - **探索**模式按需加载地球、房间和设备，可查看七层协议与内核处理过程。
   - **实验**模式可修改报文、Clash 规则与拓扑，观察模拟结果和丢包位置。切换模式保留进度，改动配置会重新计算路径。
   - 7 条循序渐进的学习路径：**局域网直连 → DNS 与公网 → NAT 与 IPv6 → Clash 代理分流 → 内网穿透（ngrok）→ Tailscale 组网 → 全开冲突演示（双网卡 + Clash + Tailscale + ngrok）**。
   - **三级空间钻取**：从跨太平洋地球仪全景，点击任意建筑进入室内机房/房间（东京家庭房间、NTT 接入楼道、千叶海缆登陆站、洛杉矶互联走廊、美西代理机房、硅谷云与 CDN 园区），进一步透视单台设备的 OSI 七层边界、硬件模块与运行进程。
   - **Blender 风格视口导航**：左键平移、中键/右键 360° 无死角自由翻滚（无南北极锁死）、滚轮缩放，配合右上角**视口导航控件（Viewport Gizmo）**（支持坐标轴一键对齐，以及拖到屏幕边缘时的连续抓取与穿越旋转）。
   - **可交互沙盒面板**：支持逐字节协议溯源（Byte Provenance）、主机终端模拟命令（`ping` / `curl` / `ip route` 等）、自定义拓扑节点/链路连线，以及 TCP 标志位与路由干预注入。

2. **2D 抓包台**
   - **双网卡分流实验**：模拟 Wi-Fi 与有线双网卡共存时的跃点数（Metric）选举、静态路由表、默认网关抢占与非对称路由排错。
   - **Clash 内核实验**：可视化 TUN 虚拟网卡接管、Fake-IP（`198.18.0.0/16`）DNS 映射、规则引擎分流（`DIRECT` / `PROXY` / `REJECT`）与加密隧道封装全流程。

3. **掌握度总览 / 知识图谱 / 深度学习**
   - 覆盖 32 个网络底层与代理核心知识点，支持依赖关系图谱浏览、6 维度掌握度评估（概念、机制、边界、对比、排错、源码）与 AI 导师交互式追问评测。
   - 支持本地自动保存与 Firebase 账号云端同步（受严格 Firestore 安全规则保护）。

## 快速开始

### 环境要求
- Node.js 20+

### 安装与启动

```bash
npm install
npm run dev
```

开发服务器默认运行在 `http://localhost:3000`（由 Express + Vite 中间件统一托管前端页面与 `/api/mentor/*` 接口）。

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动本地全栈开发服务器（端口 3000） |
| `npm test` | 运行全部单元测试（网络仿真引擎、3D 视口数学、掌握度引擎与 Firestore 安全规则） |
| `npm run lint` | 执行 TypeScript 静态类型检查（`tsc --noEmit`） |
| `npm run build` | 构建生产前端静态资源到 `dist/` |
| `npm start` | 以生产模式启动 Express 服务（托管 `dist/` 与 API） |

## 环境变量配置

复制 `.env.example` 为 `.env` 并按需填写：

| 变量名 | 必填 | 说明 |
| --- | --- | --- |
| `GEMINI_API_KEY` | 启用 AI 导师时必填 | 服务端调用 Gemini API 的密钥，仅在服务端读取，不暴露到浏览器端 |
| `GEMINI_MODEL` | 否 | 指定 AI 导师使用的 Gemini 模型名称，默认 `gemini-2.5-flash` |
| `PORT` | 否 | Express 监听端口，默认 `3000` |

## 部署说明

项目同时支持两种部署形态，并复用同一份后端处理逻辑（`server/mentorHandlers.ts`）：
- **Node.js / Express 容器部署**：执行 `npm run build` 后运行 `npm start`（入口 `server.ts`）。
- **Vercel Serverless 部署**：直接通过 `vercel.json` 将 `/api/mentor/probe` 与 `/api/mentor/assess` 映射到 `api/mentor/*.ts`。

## 项目导航

| 需要修改的功能 | 代码入口 |
| --- | --- |
| 3D 工作台、场景和检查器 | [components/three](src/components/three/) |
| 双网卡、Clash 和改包沙盒 | [components/lab2d](src/components/lab2d/) |
| 学习页面与 AI 导师界面 | [components/learning](src/components/learning/) |
| 网络仿真、报文编码和内核路径 | [simulation](src/simulation/) |
| 课程内容和知识词条 | [curriculum](src/curriculum/) · [knowledge](src/knowledge/) |

[架构与模块职责](docs/ARCHITECTURE.md) · [安全规范](docs/SECURITY.md) · [优化路线图](docs/ROADMAP.md) · [历史完成清单](docs/HISTORY.md)
