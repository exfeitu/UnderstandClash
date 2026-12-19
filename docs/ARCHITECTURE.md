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
│   │   ├── packetEngine.ts              # 数据包公共入口
│   │   ├── packet/                      # 字节操作、应用层载荷、帧编码、逐跳构帧、差异和判定
│   │   ├── kernelCrossingEngine.ts      # 内核模式调度、3D 场景与内核步骤映射
│   │   ├── kernel/                      # 5 种内核路径、节点定义与跨态计数
│   │   ├── networkSandbox.ts            # 终端命令仿真、自定义拓扑与常见网站元数据
│   │   ├── globeMath.ts                 # 经纬度球面映射与跨洋大圆航线采样
│   │   ├── globeSpaces.ts               # 6 个地球仪建筑空间与室内设备坐标拓扑
│   │   ├── viewportGizmoMath.ts         # 360° 自由翻滚、轴向对齐与屏幕空间平移数学
│   │   ├── packetLifecycle3d.ts         # 3D 数据包公共入口、场景分派与传输顺序
│   │   └── lifecycle3d/
│   │       ├── types.ts                 # 3D 生命周期类型定义与接口契约
│   │       ├── devices.ts / positions.ts / scenarios.ts   # 设备、空间定位与场景定义
│   │       ├── flowContext.ts           # 单次模拟的参数解析、阶段收集与链路生成
│   │       ├── delivery/                # 主机发包、逐跳转发、局域网、DNS、代理与直连交付
│   │       ├── flows/                   # IPv6、双重 NAT、FRP、Tailscale、ngrok、叠加网络
│   │       └── inspection/              # 七层视图、逐跳说明与字节溯源
│   ├── curriculum/
│   │   ├── types.ts                     # 知识节点、6 维度评估与进度类型
│   │   ├── curriculumData.ts            # 阶段顺序、节点列表与 ID 索引
│   │   ├── stages/                      # 按 9 个学习阶段组织的课程节点
│   │   └── masteryEngine.ts             # 掌握度计算、解锁状态与复习推荐引擎
│   ├── knowledge/
│   │   ├── networkKnowledge.ts          # 词条索引、路由解释与报文说明
│   │   ├── dualNicArticles.ts / clashArticles.ts / guidedLabs.ts
│   │   └── clashSourceCode.ts           # Clash 核心链路源码注释对照
│   └── components/
│       ├── lab2d/
│       │   ├── Interactive2DLabView.tsx  # 双网卡与 Clash 实验切换
│       │   ├── GuidedLabBar.tsx / StepController.tsx
│       │   ├── dualNic/                  # 双网卡控制、拓扑与检查器
│       │   ├── clash/                    # Clash 控制、拓扑与检查器
│       │   └── packet/                   # 抓包解剖、改包草稿、字段编辑、判定与字节视图
│       ├── three/
│       │   ├── PacketLifecycle3D.tsx     # 工作台状态、模拟计划与面板组合
│       │   ├── workbenchConfig.ts / WorkbenchCommandBar.tsx
│       │   ├── scene/                    # WebGL 生命周期、场景更新、模型和纹理
│       │   ├── viewport/                 # 相机导航、视角控件与指针事件
│       │   └── panels/                   # 跳点、硬件、内核、七层视图、终端与拓扑面板
│       ├── learning/                     # 掌握总览、知识图谱、学习工作区和 AI 导师
│       └── shared/                       # 顶栏、知识抽屉、错误边界、开关与公共样式
└── docs/                                 # 架构、安全规范、路线图和历史完成清单
```

---

## 2. 核心架构设计原则

### 修改入口与数据流

- **工作模式**由 `components/three/PacketLifecycle3D.tsx` 统一管理。学习、探索、实验共用同一份模拟计划、当前步骤和字段选择。`JourneyHeader.tsx` 展示全局路径，`simulation/lifecycle3d/inspection/journey.ts` 只合并相邻的同类步骤，并根据实际字节变化生成字段对照。
- **学习与实验**共用 `panels/PacketBytes.tsx`。学习页通过 `HopGuide.tsx` 联动字段和字节，实验页通过 `WorkbenchInspector.tsx` 切换改包、规则及接线。修改报文字段会重算路径并将当前步骤限制在新路径范围内。
- **探索视口**由 `ExploreViewport.tsx` 按需加载。离开探索时保留相机与房间状态，暂停渲染。返回时由 ResizeObserver 恢复。学习和实验的自动播放由工作台计时，探索模式由场景动画推进。
- **调整逐跳操作和高亮**，`components/three/panels/HopMenu.tsx` 区分右键单击和地球拖动，与方向键共用步进逻辑。`simulation/lifecycle3d/inspection/hopByteDiff.ts` 按协议层和层内偏移对齐相邻步骤，避免添加包头时把原载荷标为改写。移除的字节保留上一步的偏移，不计入当前长度。透明转发复用上一帧。
- **修改逐跳讲解**，在 `simulation/lifecycle3d/inspection/hopLesson.ts` 按步骤、设备和模拟包选择讲解内容。`hopWalkthrough.ts` 从实际的相邻步骤生成交接提示，区分设备内的协议栈交接、跨设备转发、正常结束和丢包。字段改写的原因与左侧字节悬停共用 `hopByteDiff.ts` 的结果。`components/three/panels/HopGuide.tsx` 展示处理方、原理、字节对比和下一步。界面的一步可以发生在同一设备内部，不能直接当作一次路由转发。长度比较只统计当前已经封装的字节。
- **调整一次发包的路径**，从 `build3DPacketLifecycle` 开始。IPv6 目标优先于所选场景。普通 IPv4 路径先在主机封装，局域网流量提前交付，其余流量再经过代理判断和物理网卡，最后分派给 DNS、代理或直连模块。主机丢包时立即结束，避免继续生成出站步骤。
- **新增 3D 场景**，在 `lifecycle3d/types.ts` 和 `scenarios.ts` 注册，再由入口选择路径。每次模拟独立创建 `FlowContext`，通过 `pushStage` 统一编号，最后调用 `finish()` 从相邻阶段生成可视链路。
- **新增内核模式**，在 `kernel/types.ts` 和 `kernel/registry.ts` 声明，向 `kernelCrossingEngine.ts` 的 `builders` 注册实现。使用 `createTrace` 记录步骤，控制面和数据面分别计数。
- **修改 3D 交互**，指针监听和解绑放在 `bindScenePointer.ts`，相机动作放在 `useViewportNavigation.ts`。工作台先调用 `useSceneRuntime` 创建场景，再调用 `useSceneGeometry` 填充模型。播放进度通过引用传给动画帧。
- **修改 2D 改包功能**，在 `usePacketSandbox` 管理草稿与预设。该 Hook 由 `PacketLabInspector` 持有，切换解剖与沙盒标签时保留编辑状态。编辑控件与判定结果分别在 `PacketEditor` 和 `PacketVerdict`。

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
