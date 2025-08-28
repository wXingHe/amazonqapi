# Amazon Q Developer OpenAI 代理服务

完整的 Node.js 版 Amazon Q Developer OpenAI 格式代理服务，支持多用户会话管理、Function Calling、流式输出、API Key 权限验证。

## 🚀 功能特性

- ✅ **OpenAI API 兼容**: 完全兼容 `/v1/chat/completions` 格式
- ✅ **Function Calling**: 支持天气查询、时间查询、数学计算
- ✅ **多用户会话管理**: 支持多用户同时使用，自动隔离会话
- ✅ **会话超时回收**: 30分钟无活动自动清理会话
- ✅ **SSE 流式输出**: 支持实时流式响应
- ✅ **上下文保持**: 自动维护对话历史上下文
- ✅ **API Key 验证**: 防止未授权访问

## 📦 安装依赖

```bash
npm install
```

## 🔧 环境准备

### 1. 安装 Amazon Q CLI

参考官方文档：https://docs.aws.amazon.com/zh_cn/amazonq/latest/qdeveloper-ug/command-line-installing-ssh-setup-autocomplete.html

```bash
# Linux x64
curl -L https://d2bqwx6n5z8lzf.cloudfront.net/latest/q-linux-x64 -o q
chmod +x q
sudo mv q /usr/local/bin/

# 验证安装
q --version
```

### 2. 登录 Amazon Q

```bash
# 设备流程登录（适用于无 UI 环境）
q login --use-device-flow

# 或普通登录
q login
```

## 🏃 运行方式

### 方式一：直接运行 Node.js

```bash
# 使用默认 API Key (amazonq-proxy-2024)
PORT=8001 node server.js

# 使用自定义 API Key
API_KEY=your-secret-key PORT=8001 node server.js

# 后台运行
nohup API_KEY=your-secret-key PORT=8001 node server.js > app.log 2>&1 &
```

### 方式二：使用 PM2 (推荐生产环境)

```bash
# 安装 PM2
npm install -g pm2

# 启动服务
pm2 start server.js --name "amazonq-proxy" \
    --env API_KEY=your-secret-key \
    --env PORT=8001

# 设置开机自启
pm2 startup
pm2 save

# 查看状态
pm2 status

# 查看日志
pm2 logs amazonq-proxy

# 重启服务
pm2 restart amazonq-proxy

# 停止服务
pm2 stop amazonq-proxy
```

## 📡 API 接口

### 1. 聊天完成

```bash
curl -X POST http://localhost:8001/v1/chat/completions \
  -H "Authorization: Bearer amazonq-proxy-2024" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "amazon-q",
    "messages": [
      {"role": "user", "content": "什么是 AWS Lambda？"}
    ],
    "user": "user123"
  }'
```

### 2. Function Calling

```bash
curl -X POST http://localhost:8001/v1/chat/completions \
  -H "Authorization: Bearer amazonq-proxy-2024" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "amazon-q",
    "messages": [
      {"role": "user", "content": "北京的天气怎么样？"}
    ],
    "user": "user123",
    "functions": [
      {
        "name": "get_weather",
        "description": "获取天气信息"
      }
    ],
    "function_call": "auto"
  }'
```

### 3. 流式聊天

```bash
curl -X POST http://localhost:8001/v1/chat/completions \
  -H "Authorization: Bearer amazonq-proxy-2024" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "amazon-q",
    "messages": [
      {"role": "user", "content": "解释 Docker"}
    ],
    "user": "user123",
    "stream": true
  }'
```

## 🔧 与 OpenAI SDK 兼容

```javascript
const OpenAI = require('openai');

const client = new OpenAI({
    baseURL: "http://localhost:8001/v1",
    apiKey: "amazonq-proxy-2024"  // 使用你的 API Key
});

const response = await client.chat.completions.create({
    model: "amazon-q",
    messages: [
        {"role": "user", "content": "AWS 最佳实践"}
    ],
    user: "sdk-user"
});

console.log(response.choices[0].message.content);
```

## 📋 可用函数

- `get_weather`: 获取城市天气信息
- `get_time`: 获取当前时间
- `calculate`: 执行数学计算

## 🔍 监控接口

```bash
# 健康检查（无需 API Key）
curl http://localhost:8001/v1/health

# 查看活跃会话
curl -H "Authorization: Bearer amazonq-proxy-2024" \
     http://localhost:8001/v1/sessions

# 获取可用函数
curl -H "Authorization: Bearer amazonq-proxy-2024" \
     http://localhost:8001/v1/functions

# 结束指定会话
curl -X POST http://localhost:8001/v1/sessions/end \
  -H "Authorization: Bearer amazonq-proxy-2024" \
  -H "Content-Type: application/json" \
  -d '{"user": "user123"}'
```

## 🚀 部署

### 服务器部署

```bash
# 1. 安装依赖
npm install

# 2. 安装并登录 Amazon Q CLI
q login --use-device-flow

# 3. 启动服务
API_KEY=your-secret-key PORT=8001 node server.js

# 4. 开放防火墙端口
sudo ufw allow 8001
```

### Docker 部署

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 8001
CMD ["node", "server.js"]
```

```bash
# 构建镜像
docker build -t amazonq-proxy .

# 运行容器
docker run -d -p 8001:8001 \
  -e API_KEY=your-secret-key \
  -e PORT=8001 \
  --name amazonq-proxy \
  amazonq-proxy
```

## 🔒 安全注意事项

- ✅ **API Key 验证**: 已内置，请修改默认 API Key
- 🔧 **HTTPS**: 生产环境建议使用 nginx 反向代理
- 🔧 **CORS**: 根据需要配置跨域策略
- 🔧 **限流**: 建议添加请求频率限制
- 🔧 **监控**: 监控资源使用和异常访问

## 📁 项目结构

```
amazonqllm/
├── server.js              # 主服务文件（带 API Key 验证）
├── package.json           # 依赖配置
├── package-lock.json      # 锁定版本
└── README.md             # 项目文档
```

## 🔑 API Key 配置

**支持两种方式传递 API Key**:

1. **Authorization Header** (推荐)
   ```bash
   -H "Authorization: Bearer your-api-key"
   ```

2. **X-API-Key Header**
   ```bash
   -H "X-API-Key: your-api-key"
   ```

**默认 API Key**: `amazonq-proxy-2024`

**生产环境请务必修改**:
```bash
API_KEY=your-production-secret-key PORT=8001 node server.js
```

## 🛠️ 依赖说明

- **express**: Web 框架
- **uuid**: 生成唯一标识符
- **axios**: HTTP 客户端（用于测试）

## 📝 注意事项

1. **Amazon Q CLI 登录**: 每台机器需要单独执行 `q login`
2. **端口配置**: 默认端口 8000，可通过 PORT 环境变量修改
3. **API Key**: 默认为 `amazonq-proxy-2024`，生产环境请修改
4. **会话管理**: 30分钟无活动自动清理会话
5. **Function Calling**: 支持天气、时间、计算三种内置函数