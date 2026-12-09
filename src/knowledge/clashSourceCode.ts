import type { KnowledgeTopicId } from './networkKnowledge';

export interface SourceCodeDeepDive {
  modulePath: string;
  language: 'Go (Mihomo / Clash)' | 'Windows / 内核伪代码';
  summary: string;
  callChain: string[];
  code: string;
  keyTakeaways: string[];
}

export const SOURCE_CODE_DEEP_DIVES: Partial<Record<KnowledgeTopicId, SourceCodeDeepDive>> = {
  // === CLASH (MIHOMO) GO SOURCE CODE PRINCIPLES ===
  'clash-inbound': {
    modulePath: 'listener/mixed/mixed.go · tunnel/tunnel.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      'Clash 的 7890 端口之所以叫 Mixed Port（混合端口），是因为它在 TCP 握手后先“偷看”客户端发来的第 1 个字节：如果是 0x05 就走 SOCKS5 协议，否则走 HTTP/HTTPS 代理，然后统一包装成 ConnContext 塞进全局 channel 交给 Tunnel 协程处理。',
    callChain: [
      'net.Listen("tcp", bindAddr)',
      'mixed.handleConn(conn)',
      'Peek(1 byte): 0x05 → SOCKS5 / 其余 → HTTP',
      '构造 constant.Metadata{Host, DstPort, Type}',
      'tunnel.TCPIn() <- connCtx',
    ],
    code: `// listener/mixed/mixed.go (核心简化逻辑)
func handleConn(conn net.Conn, in chan<- C.ConnContext) {
    bufConn := N.NewBufferedConn(conn)
    // 偷看首字节，不消耗流数据
    head, err := bufConn.Peek(1)
    if err != nil {
        conn.Close()
        return
    }

    switch head[0] {
    case socks5.Version: // 0x05 -> SOCKS5 协议握手
        socks.HandleSocks5(bufConn, in)
    default:             // GET / CONNECT -> HTTP 代理
        http.HandleConn(bufConn, in)
    }
}

// tunnel/tunnel.go: 主调度协程不断从 channel 取连接
func process() {
    for conn := range tcpQueue {
        go handleTCPConn(conn) // 每个连接起一个轻量 goroutine
    }
}`,
    keyTakeaways: [
      'Go 的 goroutine + channel 架构让 Clash 能轻松并发处理上万条代理连接，入站层与核心路由层彻底解耦。',
      '无论来自 HTTP、SOCKS5 还是 TUN，最终都归一化成同一个 constant.Metadata 结构体进入后续规则匹配。',
    ],
  },

  'tun-nic': {
    modulePath: 'listener/sing_tun/server.go · tun/stack.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      'TUN 网卡在操作系统里是一个三层字符设备（Windows 用 WinTUN 驱动）。Clash 并不自己手写完整 TCP/IP，而是调用 sing-tun 内置的 gVisor/System 用户态协议栈，把原始 IP 包重新组装成 Go 标准的 net.Conn，再直接塞回 tunnel.TCPIn()！',
    callChain: [
      'WinTUN 驱动截获三层 IP Packet',
      'sing-tun 读取原始字节流',
      'gVisor/System 协议栈重组 TCP/UDP 流',
      '反查系统进程表 (ProcessName: Game.exe)',
      '组装 Metadata → tunnel.TCPIn()',
    ],
    code: `// listener/sing_tun/server.go (核心流程简化)
func (l *Listener) NewConnection(
    ctx context.Context,
    conn net.Conn,        // 用户态协议栈还原出的 TCP 连接
    meta M.Metadata,      // 含源 IP、目标 IP/端口
) error {
    // 1. 若开启了 Fake-IP，立刻反查内存小本本还原域名！
    cMeta := &C.Metadata{
        NetWork: C.TCP,
        Type:    C.TUN,
        DstIP:   meta.Destination.Addr,
        DstPort: meta.Destination.Port,
    }
    if resolver.IsFakeIP(cMeta.DstIP) {
        if host, ok := resolver.FindHostByIP(cMeta.DstIP); ok {
            cMeta.Host = host // 198.18.0.11 -> "google.com"
        }
    }
    // 2. 投递给与 :7890 完全相同的核心处理通道
    l.tcpIn <- inbound.NewSocket(conn, cMeta)
    return nil
}`,
    keyTakeaways: [
      'TUN 模式下 Clash 干了两件重活：一是注入 0/1 路由把 L3 IP 包吸进来，二是用用户态协议栈把 L3 包还原成 L4 TCP/UDP 流。',
      '还原成标准 net.Conn 后，后续 DNS 反查、规则匹配、加密出站的代码与系统代理模式 100% 复用！',
    ],
  },

  'clash-dns': {
    modulePath: 'component/fakeip/pool.go · dns/server.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      'Fake-IP 的本质是一个线程安全的【双向 LRU 内存映射池】。查询域名时用互斥锁原子递增分配 198.18.0.x 并缓存；收到连接时 O(1) 反向查出原域名，全程纯内存操作，耗时微秒级！',
    callChain: [
      'App 发送 UDP:53 DNS 请求 (google.com)',
      'dns.Server 拦截并判断 enhanced-mode == fake-ip',
      'fakeip.Pool.Lookup("google.com")',
      '互斥锁递增游标 offset++ 分配 198.18.0.11',
      '写入双表 hostToIP & ipToHost → 立即返回 DNS 响应',
    ],
    code: `// component/fakeip/pool.go (双向 LRU 映射池核心逻辑)
type Pool struct {
    mux     sync.Mutex
    ipnet   netip.Prefix        // 198.18.0.0/16
    offset  netip.Addr          // 当前分配游标
    cache   *cache.LruCache     // host <-> ip 双向映射表
}

// 1. 收到 DNS 查询：0ms 分配假 IP
func (p *Pool) Lookup(host string) netip.Addr {
    p.mux.Lock()
    defer p.mux.Unlock()

    if ip, exist := p.cache.GetByHost(host); exist {
        return ip // 已有记录直接复用
    }
    ip := p.nextAvailableIP()      // 例如 198.18.0.11
    p.cache.Put(host, ip)          // 写入“内存小本本”
    return ip
}

// 2. 入站反查：把 198.18.0.11 瞬间还原为 "google.com"
func (p *Pool) LookBack(ip netip.Addr) (string, bool) {
    return p.cache.GetByIP(ip)
}`,
    keyTakeaways: [
      'Fake-IP 根本没有发任何外网 UDP 包，所以本地解析延迟接近 0ms（微秒级内存查表）。',
      '因为假 IP 池大小有限（/16 约 6.5 万个），采用 LRU（最近最少使用）淘汰旧记录，保证长期运行内存不泄漏。',
    ],
  },

  'fakeip-principle': {
    modulePath: 'component/fakeip/pool.go · tunnel/tunnel.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      '从代码视角看 Fake-IP 的完整闭环：DNS 层 Lookup 写表 → TUN 层 LookBack 还原 metadata.Host → 出站层代理协议 (VLESS/Trojan/SS) 优先读取 metadata.Host 写入远程协议头，把假 IP 彻底丢弃在本地！',
    callChain: [
      'DNS 阶段：pool.Lookup("google.com") → 198.18.0.11',
      'TUN 入站：pool.LookBack(198.18.0.11) → metadata.Host = "google.com"',
      '清理假 IP：metadata.DstIP = netip.Addr{} (置空，防误用)',
      '代理出站：优先编码 metadata.Host 发给海外节点',
    ],
    code: `// tunnel/tunnel.go: preHandleMetadata (Fake-IP 还原关键代码)
func preHandleMetadata(metadata *C.Metadata) error {
    if metadata.DstIP.IsValid() && resolver.IsFakeIP(metadata.DstIP) {
        host, exist := resolver.FindHostByIP(metadata.DstIP)
        if !exist {
            return errors.New("fakeip mapping expired")
        }
        metadata.Host = host            // 还原真实域名 google.com
        metadata.DstIP = netip.Addr{}   // ⚠️ 清空假 IP，防止后续直连或规则误判！
        metadata.DNSMode = C.DNSFakeIP
    }
    return nil
}

// adapter/outbound/trojan.go (代理节点编码目标地址)
func serializesSocksAddr(metadata *C.Metadata) []byte {
    if metadata.Host != "" {
        return encodeDomain(metadata.Host, metadata.DstPort) // 发送域名！
    }
    return encodeIP(metadata.DstIP, metadata.DstPort)
}`,
    keyTakeaways: [
      '最关键的一行代码是 `metadata.DstIP = netip.Addr{}`：还原域名后立刻把 198.18.0.11 抹掉！',
      '这样如果后续命中了未加 no-resolve 的 GEOIP 规则，Clash 发现 DstIP 是空的，就会被迫调用本地 DNS 去查真实 IP——这就是 GEOIP 陷阱的代码根源！',
    ],
  },

  'clash-rules': {
    modulePath: 'tunnel/tunnel.go (match) · rules/common/geoip.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      'Clash 规则引擎在源码里就是一个极其直白的 `for _, rule := range rules` 顺序遍历循环。每条规则实现 `Rule` 接口（含 `Match(metadata)` 和 `ShouldResolveIP()`），第一条返回 true 的规则立刻 break 出站！',
    callChain: [
      'tunnel.match(metadata)',
      'for _, rule := range rules (严格从上到下)',
      '检查 !metadata.Resolved() && rule.ShouldResolveIP()',
      '若为 true → 阻塞调用 resolver.ResolveIP(metadata.Host)！',
      'matched, adapter := rule.Match(metadata) → 返回出站策略',
    ],
    code: `// tunnel/tunnel.go: 规则瀑布流核心循环 (高度还原真实源码)
func match(metadata *C.Metadata) (C.Proxy, C.Rule, error) {
    var resolved bool
    for _, rule := range rules {
        // ⚠️ 核心陷阱就在这 3 行代码！
        if !resolved && !metadata.Resolved() && rule.ShouldResolveIP() {
            // 规则要求必须有真实 IP（如未加 no-resolve 的 GEOIP）
            // 此时被迫暂停匹配，向上游 DNS 发起真实解析！
            ip, err := resolver.ResolveIP(ctx, metadata.Host)
            if err == nil {
                metadata.DstIP = ip
            }
            resolved = true
        }

        if matched, adapter := rule.Match(metadata); matched {
            return proxies[adapter], rule, nil // 命中即刻返回！
        }
    }
    return proxies["DIRECT"], nil, nil
}`,
    keyTakeaways: [
      '看到这 15 行 Go 代码，你就彻底明白了为什么“规则顺序”和 `no-resolve` 如此致命！',
      '当规则带 `no-resolve` 时，`rule.ShouldResolveIP()` 返回 `false`，直接跳过 DNS 解析，继续往下匹配下一条规则。',
    ],
  },

  'geoip-no-resolve-trap': {
    modulePath: 'rules/common/geoip.go · tunnel/tunnel.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      '`no-resolve` 在 Clash Go 源码里其实就是一个布尔字段 `noResolveIP bool`。它直接控制 `ShouldResolveIP()` 方法返回 `true` 还是 `false`，决定了遇到域名时是否触发阻塞式上游 DNS 查询！',
    callChain: [
      '解析配置：GEOIP,CN,DIRECT,no-resolve → noResolveIP = true',
      'ShouldResolveIP() 返回 !g.noResolveIP',
      '无 no-resolve → 返回 true → 强行执行 resolver.ResolveIP()',
      '有 no-resolve → 返回 false → 跳过解析，仅对已有 IP 生效',
    ],
    code: `// rules/common/geoip.go (真实接口实现原理)
type GEOIP struct {
    country     string // "CN"
    adapter     string // "DIRECT"
    noResolveIP bool   // 配置里是否写了 no-resolve
}

// 告诉 tunnel.match()：遇到没有 IP 的域名时，要不要强行查 DNS？
func (g *GEOIP) ShouldResolveIP() bool {
    return !g.noResolveIP
}

func (g *GEOIP) Match(metadata *C.Metadata) (bool, string) {
    ip := metadata.DstIP
    if !ip.IsValid() {
        return false, "" // 带 no-resolve 且来的是域名 -> 直接跳过！
    }
    // 查 MaxMind Country.mmdb 离线数据库判断国家码
    codes := mmdb.Instance().LookupCode(ip.AsSlice())
    return slices.Contains(codes, g.country), g.adapter
}`,
    keyTakeaways: [
      '一句话看透源码：`no-resolve` 只是让 `ShouldResolveIP()` 返回 `false`；而 `Match()` 里看到 `!ip.IsValid()` 就直接返回 `false` 跳过！',
      '如果目标是纯 IP（如 Game.exe 访问 8.8.8.8），`metadata.DstIP` 本身就已经有效，所以即使带了 `no-resolve`，GEOIP 规则依然会精准查库生效！',
    ],
  },

  'anti-loop-principle': {
    modulePath: 'component/dialer/bind_windows.go · bind_linux.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      'Clash 防死循环的终极秘密藏在 Go 标准库 `net.Dialer.Control` 回调函数里：在操作系统真正发出 TCP SYN 之前，用底层系统调用 `setsockopt` 直接把当前 Socket 绑定到物理网卡接口索引或打上路由标记，强行跳过 TUN 虚拟网卡！',
    callChain: [
      'outbound.DialContext(ctx, metadata)',
      'dialer.DialContext → 构造 net.Dialer{Control: bindIface}',
      'socket() 创建句柄（尚未 connect）',
      'Control 钩子执行：setsockopt(IP_UNICAST_IF / SO_MARK)',
      'connect() 跳过 0/1 TUN 路由，直接走物理网卡发送！',
    ],
    code: `// component/dialer/bind_windows.go (Windows 防环路核心源码原理)
func bindControl(ifaceIdx int) controlFn {
    return func(ctx context.Context, network, addr string, c syscall.RawConn) error {
        var innerErr error
        err := c.Control(func(fd uintptr) {
            // 关键系统调用：将 Socket 强行钉死在物理网卡接口索引上！
            // 内核看到 IP_UNICAST_IF 后，直接跳过 0.0.0.0/1 TUN 路由
            var idx [4]byte
            binary.BigEndian.PutUint32(idx[:], uint32(ifaceIdx))
            innerErr = windows.SetsockoptInt(
                windows.Handle(fd),
                windows.IPPROTO_IP,
                IP_UNICAST_IF, // 强制指定出站物理网卡
                int(binary.LittleEndian.Uint32(idx[:])),
            )
        })
        return errors.Join(err, innerErr)
    }
}

// Linux 等价原理 (bind_linux.go):
// unix.SetsockoptInt(int(fd), unix.SOL_SOCKET, unix.SO_MARK, routingMark)
// 配合 ip rule add fwmark <mark> lookup main 跳过 TUN 路由表`,
    keyTakeaways: [
      '这就是配置里 `auto-detect-interface: true` 背后的全部代码真相：自动找出默认物理网卡的 Interface Index，给所有出站 Socket 调用 `IP_UNICAST_IF`。',
      '没有这个 `Control` 钩子，Clash 自己连海外节点的包会被 0.0.0.0/1 再次送回 TUN，瞬间引发 100% CPU 路由死循环！',
    ],
  },

  'phys-nic': {
    modulePath: 'component/iface/iface.go · component/dialer/dialer.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      'Clash 启动时会扫描系统所有网卡，自动识别出真正的默认物理出站网卡（排除 TUN、Loopback、断开网卡），把它的 Interface Index 缓存下来，专门供 `dialer` 绑定防环路使用。',
    callChain: [
      'iface.FlushCache() 扫描系统物理网卡',
      '自动匹配默认物理网关对应的 InterfaceName (如 WLAN)',
      'dialer.DefaultInterface.Store("WLAN")',
      '所有 PROXY/DIRECT 出站连接均通过 Control 绑定该物理网卡',
    ],
    code: `// component/dialer/dialer.go (全局出站拨号器)
func DialContext(ctx context.Context, network, address string) (net.Conn, error) {
    d := &net.Dialer{
        Timeout: 5 * time.Second,
        // 挂载防环路绑定钩子：强制经由真实物理网卡发包
        Control: bindIfaceToDialer(DefaultInterface.Load()),
    }
    return d.DialContext(ctx, network, address)
}`,
    keyTakeaways: [
      '无论是 `PROXY` 连海外节点，还是 `DIRECT` 直连国内网站，底层全部走同一个 `dialer.DialContext` 绑定物理网卡。',
      '如果你在双网卡电脑上遇到 Clash 选错物理网卡，在配置里手动指定 `interface-name: "WLAN"` 就是覆盖这里的 `DefaultInterface`！',
    ],
  },

  'proxy-server': {
    modulePath: 'tunnel/tunnel.go (N.Relay) · adapter/outbound/',
    language: 'Go (Mihomo / Clash)',
    summary:
      '命中 PROXY 规则后，Clash 调用对应协议适配器（Trojan / VLESS / Shadowsocks / Hysteria2）向海外节点建立加密流，把目标域名写入加密握手中，最后启动双向 `io.Copy` 零感知透传数据。',
    callChain: [
      'proxy.DialContext(ctx, metadata) 建立 TLS/AEAD 加密通道',
      '协议头写入还原后的真实域名 (google.com:443)',
      '海外节点远端 DNS 解析并连接 google.com',
      'N.Relay(leftConn, rightConn) 双向全速转发字节流',
    ],
    code: `// tunnel/tunnel.go: 建立代理隧道并双向转发
func handleTCPConn(connCtx C.ConnContext) {
    metadata := connCtx.Metadata()
    proxy, rule, _ := match(metadata) // 命中 PROXY 策略组

    // 1. 通过防环路 dialer 连接海外节点并完成加密握手
    remoteConn, err := proxy.DialContext(ctx, metadata)
    if err != nil {
        return
    }
    defer remoteConn.Close()

    // 2. 启动双向转发（浏览器 <-> 海外代理节点）
    // 内部起两个 goroutine 分别 io.Copy(dst, src) 和 io.Copy(src, dst)
    N.Relay(connCtx.Conn(), remoteConn)
}`,
    keyTakeaways: [
      'Clash 本身对上层 HTTPS 内容是透明中转的（不解密你的 HTTPS），它只负责在外层再包一层加密隧道安全送到海外节点。',
      '核心转发就是经典双协程 `N.Relay`：读一端写另一端，关闭时优雅回收资源。',
    ],
  },

  'os-stack': {
    modulePath: 'listener/sing_tun/auto_route.go · Windows IP Helper API',
    language: 'Go (Mihomo / Clash)',
    summary:
      'Clash 开启 `auto-route: true` 时，直接调用 Windows IP Helper API (`CreateIpForwardEntry2`) 往系统内核路由表写入 `0.0.0.0/1` 与 `128.0.0.0/1` 两条高优先级路由，并在退出时通过 `DeleteIpForwardEntry2` 清理。',
    callChain: [
      'tun.Start() 创建 WinTUN 虚拟网卡 (InterfaceLUID)',
      '分配虚拟网卡 IP 198.18.0.1/16',
      '调用 CreateIpForwardEntry2 写入 0.0.0.0/1 → TUN',
      '调用 CreateIpForwardEntry2 写入 128.0.0.0/1 → TUN',
      '进程退出时 defer DeleteIpForwardEntry2 无痕还原',
    ],
    code: `// TUN 启动自动路由注入逻辑 (概念还原)
func setupAutoRoute(tunLUID uint64) error {
    routes := []netip.Prefix{
        netip.MustParsePrefix("0.0.0.0/1"),     // 覆盖 0.0.0.0 ~ 127.255.255.255
        netip.MustParsePrefix("128.0.0.0/1"),   // 覆盖 128.0.0.0 ~ 255.255.255.255
    }
    for _, prefix := range routes {
        // 写入 Windows 内核路由表，Metric=5，前缀 /1 > 物理默认路由 /0
        if err := winipcfg.LUID(tunLUID).AddRoute(prefix, gateway, 5); err != nil {
            return err
        }
    }
    return nil
}`,
    keyTakeaways: [
      '这就是为什么开启 TUN 模式需要“管理员权限 / 服务模式 (Service Mode)”：普通用户无权调用 `AddRoute` 修改内核路由表。',
      'Clash 退出时会自动清理自己写入的 `/1` 路由，原物理网卡的 `0.0.0.0/0` 保持原样，避免断网事故。',
    ],
  },

  'system-proxy-vs-tun': {
    modulePath: 'sysproxy (Windows 注册表) vs listener/sing_tun/server.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      '系统代理与 TUN 在代码架构上是完全不同的两层：系统代理只是改了 Windows 注册表里的一个字符串，靠浏览器自觉来连 `:7890`；而 TUN 是直接打开 WinTUN 内核驱动句柄，从网卡层把所有进程的原始 IP 字节流读进 Go 进程。',
    callChain: [
      '系统代理：RegSetValue(ProxyEnable=1, ProxyServer="127.0.0.1:7890")',
      '浏览器主动读取注册表 → TCP Connect 127.0.0.1:7890',
      'TUN 模式：wintun.OpenAdapter("Mihomo") + AddRoute(0/1, 128/1)',
      '所有进程 IP 包 → 内核路由表 → WinTUN → Go ReadPacket()',
    ],
    code: `// 方式 A：系统代理 (应用层约定，不改路由表)
// 客户端 GUI 调用 Windows WinINet API 写注册表：
// HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings
//   ProxyEnable = 1
//   ProxyServer = "127.0.0.1:7890"
// ⚠️ Game.exe / curl 等不读取该注册表，直接绕过！

// 方式 B：TUN 虚拟网卡 (三层内核强接管)
for {
    // 直接从 WinTUN 驱动循环读取原始 IPv4/IPv6 数据包
    rawPacket, err := tunDevice.ReadPacket()
    if err != nil {
        break
    }
    // 喂给 gVisor/System 用户态协议栈重组为 TCP/UDP 连接并送入 Tunnel
    netStack.InjectInbound(rawPacket)
}`,
    keyTakeaways: [
      '系统代理零权限开销，但不接管游戏、终端与绝大多数 UDP 流量。',
      'TUN 接管全系统所有进程（TCP + UDP），但必须配合 `auto-route` 与防环路 `bind_windows.go` 协同工作。',
    ],
  },

  'tun-split-route': {
    modulePath: 'listener/sing_tun/auto_route.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      '用二进制视角看 `0.0.0.0/1` 与 `128.0.0.0/1`：子网掩码 `128.0.0.0` 转成二进制就是 `10000000.00000000.00000000.00000000`（只检查第 1 个比特位），前缀长度 `/1` 刚好比默认路由 `/0` 多 1 位！',
    callChain: [
      '目标 IP 8.8.8.8 二进制开头为 0 → 匹配 0.0.0.0/1 (前缀 1)',
      '目标 IP 142.250.190.46 开头为 1 → 匹配 128.0.0.0/1 (前缀 1)',
      '与物理网卡 0.0.0.0/0 (前缀 0) 比较：1 > 0 → TUN 完胜！',
    ],
    code: `// 二进制位运算证明为什么两条 /1 路由 = 全世界
const mask1 uint32 = 0x80000000 // 128.0.0.0 -> 10000000... (前缀 /1)

// 任意 IPv4 地址 ip：
// 情况 A: (ip & mask1) == 0x00000000 -> 命中 0.0.0.0/1   (0.0.0.0 ~ 127.255.255.255)
// 情况 B: (ip & mask1) == 0x80000000 -> 命中 128.0.0.0/1 (128.0.0.0 ~ 255.255.255.255)

// 因为所有 IPv4 的最高位非 0 即 1，且前缀长度 1 > 0，
// 所以系统内核 LPM 查表 100% 选中 Clash-TUN！`,
    keyTakeaways: [
      '只要懂这一行位运算，不仅看懂了 Clash TUN，也同时看懂了 OpenVPN、WireGuard 和 Tailscale 的全局接管底层代码！',
      '同时保留原本的 `0.0.0.0/0` 不被删除，让物理网卡基础路由随时可无损回退。',
    ],
  },

  'allow-lan-principle': {
    modulePath: 'listener/listener.go',
    language: 'Go (Mihomo / Clash)',
    summary:
      '在 Go 网络编程中，`Allow LAN` 对应的代码改动只有一行：决定把 `net.Listen` 的监听地址拼成 `127.0.0.1:7890`（仅本机回环可见）还是 `:7890` / `0.0.0.0:7890`（向所有物理网卡开放）。',
    callChain: [
      '读取配置 allow-lan 与 bind-address',
      'allowLan == false → addr = "127.0.0.1:7890"',
      'allowLan == true  → addr = "0.0.0.0:7890"',
      'net.Listen("tcp", addr) 绑定内核监听套接字',
    ],
    code: `// listener/listener.go (监听地址生成逻辑)
func genAddr(bindAddress string, port int, allowLan bool) string {
    if !allowLan {
        // 仅绑定本地回环接口，局域网其他机器发来的 SYN 会被内核直接回 TCP RST
        return net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
    }
    if bindAddress == "*" || bindAddress == "" {
        bindAddress = "0.0.0.0" // 监听所有网卡（Wi-Fi + 有线网口）
    }
    return net.JoinHostPort(bindAddress, strconv.Itoa(port))
}`,
    keyTakeaways: [
      '关闭 Allow LAN 是在 TCP 内核层就直接拒收外部连接，根本不会进入 Clash 业务代码，因此最安全。',
      '如果处于公共 Wi-Fi 且开启了 Allow LAN，建议配合 `authentication` 设置账号密码防止陌生人蹭代理。',
    ],
  },

  // === MODE 1 OS KERNEL CODE PRINCIPLES ===
  'route-engine': {
    modulePath: 'Windows TCPIP.SYS · GetBestRoute2 / LPM 算法',
    language: 'Windows / 内核伪代码',
    summary:
      '操作系统内核执行路由查找的核心函数（Windows 为 `GetBestRoute2`）非常简洁：对每条路由用子网掩码做按位与，先按前缀长度降序，再按跃点数 Metric 升序，选出第 1 名！',
    callChain: [
      '目标 IP 进入 TCP/IP 内核栈',
      '遍历路由表：(dstIP & route.Mask) == (route.Dest & route.Mask)',
      '按 PrefixLength 降序排序（/32 > /24 > /1 > /0）',
      '前缀相同时按 Metric 升序排序（25 < 35）',
      '返回最佳网卡与下一跳网关（空则返回 ENETUNREACH）',
    ],
    code: `// Windows / Linux 内核最长前缀匹配 (LPM) 核心逻辑伪代码
function findBestRoute(targetIP: uint32, table: Route[]): Route | null {
    const matched = table.filter(r => {
        const mask = r.prefix === 0 ? 0 : (0xFFFFFFFF << (32 - r.prefix)) >>> 0;
        return (targetIP & mask) === (r.dest & mask);
    });

    if (matched.length === 0) return null; // 无路可走 -> 内核直接丢弃，零泄漏！

    matched.sort((a, b) => {
        if (b.prefix !== a.prefix) return b.prefix - a.prefix; // 1. 最长前缀绝对优先
        return a.metric - b.metric;                            // 2. 前缀相等比跃点数
    });
    return matched[0];
}`,
    keyTakeaways: [
      '这 12 行代码就是本实验室左侧真实运行的底层路由匹配算法，也是真实 Windows/Linux 内核的数学本质。',
      '若没有任何路由条目匹配（例如断开 Wi-Fi 且未填内网网关），内核直接返回不可达，绝对不会把外网包送进内网。',
    ],
  },

  'lpm-principle': {
    modulePath: 'IPv4 CIDR 位运算 · 路由表决策内核',
    language: 'Windows / 内核伪代码',
    summary:
      '所谓“子网掩码”就是一把二进制尺子：前缀 `/24` 表示前 24 个比特必须严丝合缝，`/0` 表示 0 个比特需要匹配（什么都收）。数字越大匹配越苛刻，因此权重永远排第一。',
    callChain: [
      'IP 转 32 位无符号整数',
      '按位与运算 (IP & Mask) 提取网络号',
      '比对 PrefixLength：/24 (24位) > /1 (1位) > /0 (0位)',
      '同前缀比对 Metric：小者胜出',
    ],
    code: `// 举例：访问 192.168.50.10 时两条路由如何对决？
// 候选 A: 192.168.50.0/24 (掩码 255.255.255.0 -> 前缀 24, Metric 281)
// 候选 B: 0.0.0.0/0       (掩码 0.0.0.0       -> 前缀  0, Metric  25)

// 第一轮比前缀长度：24 > 0  -> 候选 A 直接秒杀获胜！
// 根本轮不到比 Metric (281 vs 25)！`,
    keyTakeaways: [
      '理解“前缀长度 > Metric”这个两级排序，就能解释 99% 的双网卡与 VPN/Clash 路由疑难杂症。',
      '同理，添加 `10.0.0.0/24` 静态路由或 TUN 注入 `0.0.0.0/1`，本质都是靠更长的前缀合法赢过 `0.0.0.0/0`。',
    ],
  },

  'ics-isolation': {
    modulePath: 'Windows 注册表 IPEnableRouter · Linux net.ipv4.ip_forward',
    language: 'Windows / 内核伪代码',
    summary:
      '网卡收到数据包后，内核第一件事就是检查目的 IP 是不是自己。如果不是自己，只有当内核转发开关 (`IPEnableRouter=1` 或开启 ICS) 打开时才转发，否则直接 drop！',
    callChain: [
      '有线网卡收到 NAS 发来的包 (Dst = 110.242.68.66)',
      '内核检查：Dst 是否等于本机任一网卡 IP？ → 否',
      '检查转发开关：IPEnableRouter / ICS 是否开启？',
      '关闭(默认) → 立即丢弃包，保持纯净内网隔离',
      '开启 → 执行 SNAT 改写源 IP 为 Wi-Fi IP 并查表发出',
    ],
    code: `// 操作系统内核入站处理伪代码
function onPacketReceived(pkt: IPPacket) {
    if (isLocalInterfaceIP(pkt.dstIP)) {
        return deliverToLocalApp(pkt); // 发给笔记本自己的，正常接收
    }

    // 发给别人（如 NAS 想借笔记本访问百度）：
    if (!kernel.ipForwardingEnabled && !icsService.enabled) {
        dropPacket(pkt);               // 🛡️ 默认丢弃！双网卡天然隔离
        return;
    }

    // 若开启了 ICS / 网桥，则执行 NAT 转发到另一张网卡（打破隔离！）
    pkt.srcIP = wifiInterface.ip;
    forwardViaRouteTable(pkt);
}`,
    keyTakeaways: [
      '主机（Host）和路由器（Router）在代码层面最核心的区别，就是这一个 `ipForwardingEnabled` 开关！',
      '这也是为什么同时连接外网 Wi-Fi 与离线内网网线时，只要不开 ICS/网桥且内网不填默认网关，就能保持安全隔离。',
    ],
  },
};
