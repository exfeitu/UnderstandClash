# 系统架构与安全设计文档

本文档记录「Clash 与真实网络 3D 实验室」的模块分层、目录职责、3D 空间建模架构、前后端接口设计以及 Firestore 数据安全规范。

---

## 1. 目录结构总览

```text
├── server.ts                            # 本地与 Node 生产环境 Express 入口（挂载 Vite / dist 与 /api/mentor/*）
├── server/
│   └── mentorHandlers.ts                # AI 导师核心业务处理器（Express 与 Vercel 共享）
├── api/mentor/
│   ├── probe.ts                         # Vercel Serverless 入口：生成启发式追问
│   └── assess.ts                        # Vercel Serverless 入口：6 维度掌握度评测
├── firestore.rules                      # Firestore 生产安全规则
├── firestore.rules.test.ts              # 安全规则静态与对抗测试
├── firebase-blueprint.json              # Firestore 集合 Schema 蓝图
├── src/
│   ├── App.tsx                          # 顶层应用路由与状态协调外壳
│   ├── firebase.ts                      # Firebase Auth 与 Firestore 客户端初始化
│   ├── hooks/
│   │   └── useMasteryProgress.ts        # 学习进度持久化、Firebase 登录态与云端同步 Hook
│   ├── simulation/                      # 纯 TypeScript 网络仿真与数学引擎（零 React 依赖，均配单元测试）
│   │   ├── types.ts                     # 双网卡、Clash 与公共网络基础类型
│   │   ├── dualNicEngine.ts             # 双网卡路由与跃点数仿真引擎
│   │   ├── clashEngine.ts               # Clash TUN / Fake-IP / 规则分流仿真引擎
│   │   ├── packetEngine.ts              # 协议帧构造与报文字段拆解引擎
│   │   ├── networkSandbox.ts            # 终端命令仿真、自定义拓扑与常见网站元数据
│   │   ├── globeMath.ts                 # 经纬度球面映射与跨洋大圆航线采样
│   │   ├── globeSpaces.ts               # 6 个地球仪建筑空间与室内设备坐标拓扑
│   │   ├── viewportGizmoMath.ts         # 360° 自由翻滚、轴向对齐与屏幕空间平移数学
│   │   ├── packetLifecycle3d.ts         # 7 大学习路径的 3D 数据包全生命周期编排器
│   │   └── lifecycle3d/
│   │       ├── types.ts                 # 3D 生命周期类型定义与接口契约
│   │       └── byteProvenance.ts        # 逐字节 Wire-Level 报文来源溯源分析器
│   ├── curriculum/
│   │   ├── types.ts                     # 知识节点、6 维度评估与进度类型
│   │   ├── curriculumData.ts            # 32 节点结构化课程数据与前置依赖关系
│   │   └── masteryEngine.ts             # 掌握度计算、解锁状态与复习推荐引擎
│   ├── knowledge/
│   │   ├── networkKnowledge.ts          # 网络协议与排错百科词条库
│   │   └── clashSourceCode.ts           # Clash 核心链路源码注释对照
│   └── components/
│       ├── PacketLifecycle3D.tsx        # 3D 视口核心容器（WebGL 渲染循环、相机与交互调度）
│       ├── three/
│       │   ├── workbenchConfig.ts       # 3D 工作台配置、场景分组、硬件元数据与偏好读取
│       │   ├── WorkbenchCommandBar.tsx  # 顶部路径切换、播放控制、多选冲突条与实时遥测栏
│       │   ├── OverviewInspectorPanel.tsx # 右侧「总览」面板（路径时间线、6 大空间与室内设备）
│       │   ├── DeviceHardwarePanel.tsx  # 右侧「硬件」面板（OSI 层级、主机硬件与进程）
│       │   ├── SandboxDockPanels.tsx    # 右侧「抓包 / 终端 / 组网」交互面板
│       │   ├── ViewportGizmo.tsx        # Blender 风格右上角视口导航控件（含边缘连续抓取）
│       │   ├── earthGlobeBuilder.ts     # 地球仪表面、经纬网格、陆地与海底光缆网格构建
│       │   ├── globeSpacesBuilder.ts    # 6 座建筑外观与室内机房/房间场景构建
│       │   └── sceneBuilders.ts         # 可展开 OSI 设备、套娃数据包与接触阴影构建
│       ├── Interactive2DLabView.tsx     # 2D 抓包台主容器（双网卡 + Clash 双实验切换）
│       ├── DualNicControls.tsx / DualNicTopology.tsx / DualNicInspector.tsx
│       ├── ClashControls.tsx / ClashTopology.tsx / ClashInspector.tsx
│       ├── PacketLabInspector.tsx / GuidedLabBar.tsx / StepController.tsx
│       ├── MasteryDashboard.tsx / DependencyGraphView.tsx / NodeStudyWorkspace.tsx
│       ├── AiMentorPanel.tsx / KnowledgeDrawer.tsx / TopBar.tsx / ErrorBoundary.tsx
│       └── MasteryStatusBadge.tsx / ToggleSwitch.tsx / toneStyles.ts
```

---

## 2. 核心架构设计原则

### 2.1 逻辑与视图彻底解耦
- 所有网络路由判定、Clash 规则匹配、逐字节报文封装溯源、球面路径插值、3D 视口相机翻滚以及掌握度打分逻辑，均位于 `src/simulation/` 与 `src/curriculum/` 的纯 TypeScript 模块中。
- 纯逻辑模块不依赖 React、DOM 或 WebGL，可通过 `npm test`（基于 `tsx --test` + `node:test`）在毫秒级完成全量回归校验。

### 2.2 三级 3D 空间与视口交互架构
- **地球仪级（Globe）**：基于 `globeMath.ts` 与 `globeSpaces.ts` 将东京家庭房间、NTT 接入楼道、千叶海缆登陆站、洛杉矶互联走廊、美西代理机房与硅谷云与 CDN 园区精确锚定在陆地经纬度坐标上，并通过跨太平洋大圆航线弧线连接。
- **室内空间级（Room / Rack）**：点击任意建筑可钻取进入对应室内微缩场景，直观查看房间/机房内设备间的物理网线、Wi-Fi 无线链路或光纤跳线，并支持从任意房间随时一键返回地球仪全景。
- **设备内核级（Device / OSI）**：选中具体设备（如用户电脑或光猫路由器）时，支持垂直展开 OSI 七层边界、硬件网卡模块与软件进程（Antigravity、Clash 内核、Tailscale 守护进程、ngrok 客户端等），并在「抓包」面板中逐字节高亮对应字段的来源层与修改原因。
- **自由翻滚视口（Infinite Tumble & Edge-Grab Gizmo）**：采用基于四元数/局部正交基的 `computeFreeTumbleOrbit`，彻底解除传统 `OrbitControls` 在南北极的极角锁死；右上角 `ViewportGizmo` 支持点击坐标轴对齐视角、手掌平移与边缘触发的连续鼠标抓取旋转。

### 2.3 统一服务端 API 架构
- AI 导师涉及的两个接口（`POST /api/mentor/probe`、`POST /api/mentor/assess`）的提示词、输入校验、JSON Schema 约束和 Gemini SDK 调用全部集中在 `server/mentorHandlers.ts`。
- 本地/Node 生产服务器（`server.ts`）与 Vercel Serverless 路由（`api/mentor/probe.ts`、`api/mentor/assess.ts`）仅做薄层 HTTP 适配并共享同一实现，杜绝提示词或模型版本漂移。
- 密钥 `GEMINI_API_KEY` 严格仅在服务端通过环境变量读取，前端仅请求同源 `/api/mentor/*`。

---

## 3. Firestore 数据安全规范与不变量

云端同步数据存储于 `/users/{userId}` 及其子集合 `/users/{userId}/mastery/{nodeId}`，安全规则定义在 `firestore.rules`，并由 `firestore.rules.test.ts` 进行静态不变量校验。

### 3.1 核心安全不变量
1. **严格所有权隔离**：`/users/{userId}` 与 `/users/{userId}/mastery/{nodeId}` 仅允许已完成邮箱验证且 `request.auth.uid == userId && data.ownerId == request.auth.uid` 的本人读写。
2. **父文档存在性门控**：写入 `/users/{userId}/mastery/{nodeId}` 时，父文档 `/users/{userId}` 必须已存在且归属同一用户，防止孤儿写入。
3. **关键字段不可篡改**：创建后禁止修改 `ownerId`、`nodeId` 与 `createdAt`。
4. **服务端时间戳强约束**：创建时 `createdAt == request.time`，创建及更新时 `updatedAt == request.time`，拒绝客户端伪造时间。
5. **字段白名单与类型边界**：使用 `hasOnly` 拒绝未声明的幽灵字段；所有字符串均限制最大长度（如学习笔记上限 `8000` 字符）；6 项掌握度维度严格限制在 `[0, 4]` 区间；`activeStep` 限制在 `[1, 10]` 区间。
6. **掌握状态防作弊**：将 `status` 标记为 `'mastered'` 时，必须同时满足 `verificationCount >= 1` 且 6 项维度得分均 `>= 2`。

### 3.2 对抗性载荷检查清单（均须返回 `PERMISSION_DENIED`）
1. 未登录读取（`auth == null`）
2. 未验证邮箱写入（`email_verified == false`）
3. 越权读取他人进度（IDOR：`uid1` 读取 `uid2`）
4. 伪造归属人（写入 `ownerId != request.auth.uid`）
5. 注入未定义字段（如 `isAdmin: true`）
6. 超长非法文档 ID 投毒
7. 父级用户资料文档不存在时的子集合孤儿写入
8. 更新时篡改 `createdAt` 或 `nodeId`
9. 客户端伪造过期或未来时间戳（`updatedAt != request.time`）
10. 维度分值越界或类型注入（如 `dimConcept: 999` 或字符串）
11. 未完成校验或低分强行写入 `status: "mastered"`
12. 超过长度上限的超大学习笔记写入（DoW 防护）
