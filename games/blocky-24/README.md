# Blocky 24

Playbox 的第一款游戏：鼠标悬浮或触屏点积木，显示运算符。先点运算符，再点另一块积木进行计算，最后拼出 24。

[在线游玩](https://BreadQiu.github.io/Playbox/blocky-24/)

## 本地开发

从 Playbox 仓库根目录运行：

```powershell
npm install
npm run dev
```

## 测试

```powershell
npm test --workspace @playbox/blocky-24 -- --run
npm run test:e2e --workspace @playbox/blocky-24
```

游戏源码位于 `src/`，使用精确分数、可复用求解器、Pointer Events和 Web Audio API。
