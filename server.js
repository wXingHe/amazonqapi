const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { spawn } = require('child_process');

const app = express();
app.use(express.json());

// API Key 验证
const API_KEY = process.env.API_KEY || 'amazonq-proxy-2024';

function authenticateApiKey(req, res, next) {
    const authHeader = req.headers.authorization;
    const apiKey = authHeader && authHeader.startsWith('Bearer ') 
        ? authHeader.substring(7) 
        : req.headers['x-api-key'];
    
    if (!apiKey || apiKey !== API_KEY) {
        return res.status(401).json({ error: 'Unauthorized: Invalid API key' });
    }
    
    next();
}

// 会话管理
const sessions = new Map();
const SESSION_TIMEOUT = 30 * 60 * 1000; // 30分钟

// 清理过期会话
function cleanupSessions() {
    const now = Date.now();
    for (const [userId, session] of sessions.entries()) {
        if (now - session.lastUsed > SESSION_TIMEOUT) {
            sessions.delete(userId);
            console.log(`会话超时回收: ${userId}`);
        }
    }
}

// 内置函数定义
const availableFunctions = {
    get_weather: {
        name: 'get_weather',
        description: '获取指定城市的天气信息',
        parameters: {
            type: 'object',
            properties: {
                city: { type: 'string', description: '城市名称' },
                unit: { type: 'string', enum: ['celsius', 'fahrenheit'], description: '温度单位' }
            },
            required: ['city']
        }
    },
    get_time: {
        name: 'get_time',
        description: '获取当前时间',
        parameters: {
            type: 'object',
            properties: {
                timezone: { type: 'string', description: '时区，如 Asia/Shanghai' }
            }
        }
    },
    calculate: {
        name: 'calculate',
        description: '执行数学计算',
        parameters: {
            type: 'object',
            properties: {
                expression: { type: 'string', description: '数学表达式，如 "2+3*4"' }
            },
            required: ['expression']
        }
    }
};

// 执行函数调用
async function executeFunction(functionName, args) {
    switch (functionName) {
        case 'get_weather':
            return {
                city: args.city,
                temperature: Math.floor(Math.random() * 30) + 10,
                condition: ['晴天', '多云', '小雨'][Math.floor(Math.random() * 3)],
                unit: args.unit || 'celsius'
            };
        
        case 'get_time':
            const now = new Date();
            return {
                current_time: now.toLocaleString('zh-CN', { 
                    timeZone: args.timezone || 'Asia/Shanghai' 
                }),
                timestamp: now.getTime()
            };
        
        case 'calculate':
            try {
                // 简单的数学计算（生产环境应使用安全的计算库）
                const result = eval(args.expression.replace(/[^0-9+\-*/().\s]/g, ''));
                return { result, expression: args.expression };
            } catch (error) {
                return { error: '计算表达式无效' };
            }
        
        default:
            return { error: `未知函数: ${functionName}` };
    }
}

// 检测是否需要函数调用
function needsFunctionCall(message) {
    const text = message.toLowerCase();
    if (text.includes('天气') || text.includes('weather')) return 'get_weather';
    if (text.includes('时间') || text.includes('time')) return 'get_time';
    if (text.match(/\d+[+\-*/]\d+/) || text.includes('计算')) return 'calculate';
    return null;
}

// 获取或创建会话
function getOrCreateSession(userId) {
    cleanupSessions();
    
    if (!sessions.has(userId)) {
        sessions.set(userId, {
            id: uuidv4(),
            userId,
            context: [],
            lastUsed: Date.now(),
            createdAt: new Date().toISOString()
        });
        console.log(`新建会话: ${userId}`);
    } else {
        sessions.get(userId).lastUsed = Date.now();
    }
    
    return sessions.get(userId);
}

// 调用 Amazon Q CLI
async function callAmazonQ(prompt, context = []) {
    try {
        console.log('正在调用 Amazon Q CLI...');
        
        // 构建完整提示
        let fullPrompt = prompt;
        if (context.length > 0) {
            const contextStr = context.slice(-3).map(msg => 
                `${msg.role}: ${msg.content}`
            ).join('\n');
            fullPrompt = `Previous context:\n${contextStr}\n\nCurrent question: ${prompt}`;
        }
        
        return new Promise((resolve, reject) => {
            // 设置超时
            const timeout = setTimeout(() => {
                console.log('Amazon Q CLI 调用超时');
                resolve('Amazon Q CLI 调用超时，请检查网络连接或登录状态。');
            }, 10000); // 10秒超时
            
            // Q CLI 使用自己的登录状态，不需要额外环境变量
            
            // 使用非交互式模式调用 Amazon Q CLI
            const qProcess = spawn('q', ['chat', '--non-interactive', fullPrompt]);
            
            let output = '';
            let error = '';
            
            qProcess.stdout.on('data', (data) => {
                output += data.toString();
            });
            
            qProcess.stderr.on('data', (data) => {
                error += data.toString();
            });
            
            qProcess.on('close', (code) => {
                clearTimeout(timeout);
                if (code === 0 && output.trim()) {
                    console.log('Q CLI 响应成功');
                    // 清理 ANSI 转义字符
                    const cleanOutput = output
                        .replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '') // 移除 ANSI 转义序列
                        .replace(/[\u0000-\u001F\u007F-\u009F]/g, '') // 移除控制字符
                        .replace(/^[>\s]*/, '') // 移除开头的 > 和空格
                        .replace(/\n\s*\n/g, '\n') // 合并多个换行
                        .trim();
                    resolve(cleanOutput);
                } else {
                    console.log('Q CLI 失败:', error);
                    // 如果 ask 命令不存在，尝试其他方式
                    if (error.includes('Unknown command') || error.includes('not found')) {
                        resolve(`Amazon Q CLI 版本可能不支持非交互式调用。\n\n关于 "${prompt}" 的问题：\n\n建议升级到最新版本的 Amazon Q CLI 或使用 AWS SDK。\n\n当前时间: ${new Date().toLocaleString()}`);
                    } else {
                        resolve(`Amazon Q CLI 调用失败：${error}\n\n当前时间: ${new Date().toLocaleString()}`);
                    }
                
                }
            });
        });
        
    } catch (error) {
        console.error('调用 Amazon Q 时发生错误:', error);
        return `处理请求时发生错误: ${error.message}`;
    }
}

// 流式调用 Amazon Q
async function* callAmazonQStream(prompt, context = []) {
    try {
        const answer = await callAmazonQ(prompt, context);
        const words = answer.split(' ');
        
        for (let i = 0; i < words.length; i++) {
            const chunk = {
                id: `chatcmpl-${uuidv4().substring(0, 8)}`,
                object: 'chat.completion.chunk',
                created: Math.floor(Date.now() / 1000),
                model: 'amazon-q',
                choices: [{
                    index: 0,
                    delta: { content: words[i] + (i < words.length - 1 ? ' ' : '') },
                    finish_reason: null
                }]
            };
            
            yield `data: ${JSON.stringify(chunk)}\n\n`;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        
        // 结束标记
        const endChunk = {
            id: `chatcmpl-${uuidv4().substring(0, 8)}`,
            object: 'chat.completion.chunk',
            created: Math.floor(Date.now() / 1000),
            model: 'amazon-q',
            choices: [{
                index: 0,
                delta: {},
                finish_reason: 'stop'
            }]
        };
        
        yield `data: ${JSON.stringify(endChunk)}\n\n`;
        yield 'data: [DONE]\n\n';
        
    } catch (error) {
        const errorChunk = {
            error: {
                message: error.message,
                type: 'server_error'
            }
        };
        yield `data: ${JSON.stringify(errorChunk)}\n\n`;
    }
}

// 处理 Dify 的模型添加请求
app.post('/v1/models', (req, res) => {
    const { model, credentials } = req.body;
    
    // 验证 API Key
    const apiKey = credentials?.openai_api_key;
    if (!apiKey || apiKey !== API_KEY) {
        return res.status(401).json({ 
            error: 'Invalid API key',
            code: 'invalid_api_key'
        });
    }
    
    // 验证模型
    if (model !== 'amazon-q') {
        return res.status(400).json({
            error: 'Model not found',
            code: 'model_not_found'
        });
    }
    
    res.json({
        result: 'success',
        model: {
            id: 'amazon-q',
            object: 'model',
            created: Math.floor(Date.now() / 1000),
            owned_by: 'amazon-q-proxy',
            capabilities: {
                chat: true,
                function_calling: true,
                streaming: true
            }
        }
    });
});

// Dify 使用的错误路径重定向
app.post('/v1/api/chat', authenticateApiKey, async (req, res) => {
    // 重定向到正确的聊天接口处理逻辑
    return handleChatCompletion(req, res);
});

// 聊天完成处理函数
async function handleChatCompletion(req, res) {
    try {
        const { model, messages, user, stream = false, functions, function_call } = req.body;
        
        if (!messages || messages.length === 0) {
            return res.status(400).json({ error: 'messages 不能为空' });
        }
        
        const userId = user || `anonymous-${uuidv4().substring(0, 8)}`;
        const session = getOrCreateSession(userId);
        
        const userMessages = messages.filter(m => m.role === 'user');
        if (userMessages.length === 0) {
            return res.status(400).json({ error: '至少需要一条用户消息' });
        }
        
        const userMessage = userMessages[userMessages.length - 1].content;
        
        const shouldCallFunction = functions && (function_call === 'auto' || needsFunctionCall(userMessage));
        
        if (shouldCallFunction) {
            const functionName = needsFunctionCall(userMessage);
            if (functionName && availableFunctions[functionName]) {
                let args = {};
                if (functionName === 'get_weather') {
                    const cityMatch = userMessage.match(/([\u4e00-\u9fa5]+市?|[a-zA-Z\s]+)/);
                    if (cityMatch) args.city = cityMatch[1];
                } else if (functionName === 'calculate') {
                    const exprMatch = userMessage.match(/([0-9+\-*/().\s]+)/);
                    if (exprMatch) args.expression = exprMatch[1].trim();
                }
                
                const functionResult = await executeFunction(functionName, args);
                
                return res.json({
                    id: `chatcmpl-${uuidv4()}`,
                    object: 'chat.completion',
                    created: Math.floor(Date.now() / 1000),
                    model: model || 'amazon-q',
                    choices: [{
                        index: 0,
                        message: {
                            role: 'assistant',
                            content: null,
                            function_call: {
                                name: functionName,
                                arguments: JSON.stringify(args)
                            }
                        },
                        finish_reason: 'function_call'
                    }],
                    function_result: functionResult
                });
            }
        }
        
        session.context.push(...messages.slice(-10));
        
        if (stream) {
            res.setHeader('Content-Type', 'text/plain');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            
            for await (const chunk of callAmazonQStream(userMessage, session.context)) {
                res.write(chunk);
            }
            res.end();
        } else {
            const answer = await callAmazonQ(userMessage, session.context);
            session.context.push({ role: 'assistant', content: answer });
            
            res.json({
                id: `chatcmpl-${uuidv4()}`,
                object: 'chat.completion',
                created: Math.floor(Date.now() / 1000),
                model: model || 'amazon-q',
                choices: [{
                    index: 0,
                    message: { role: 'assistant', content: answer },
                    finish_reason: 'stop'
                }],
                usage: {
                    prompt_tokens: userMessage.split(' ').length,
                    completion_tokens: answer.split(' ').length,
                    total_tokens: userMessage.split(' ').length + answer.split(' ').length
                }
            });
        }
        
    } catch (error) {
        console.error('处理聊天请求时发生错误:', error);
        res.status(500).json({ error: `内部服务器错误: ${error.message}` });
    }
}

// OpenAI 兼容的聊天接口
app.post('/v1/chat/completions', authenticateApiKey, async (req, res) => {
    return handleChatCompletion(req, res);
});

// 会话管理接口
app.get('/v1/sessions', authenticateApiKey, (req, res) => {
    cleanupSessions();
    
    const sessionList = {};
    for (const [userId, session] of sessions.entries()) {
        sessionList[userId] = {
            last_used: new Date(session.lastUsed).toISOString(),
            created_at: session.createdAt,
            context_length: session.context.length
        };
    }
    
    res.json({
        active_sessions: sessions.size,
        sessions: sessionList
    });
});

app.post('/v1/sessions/end', authenticateApiKey, (req, res) => {
    const { user } = req.body;
    
    if (!user) {
        return res.status(400).json({ error: 'user 字段必填' });
    }
    
    if (sessions.has(user)) {
        sessions.delete(user);
        console.log(`手动销毁会话: ${user}`);
        res.json({ message: `会话 ${user} 已结束` });
    } else {
        res.json({ message: `会话 ${user} 不存在` });
    }
});

// 获取可用函数列表
app.get('/v1/functions', authenticateApiKey, (req, res) => {
    res.json({
        functions: Object.values(availableFunctions)
    });
});

// 模型列表接口（Dify 需要）
app.get('/v1/models', authenticateApiKey, (req, res) => {
    res.json({
        object: 'list',
        data: [
            {
                id: 'amazon-q',
                object: 'model',
                created: Math.floor(Date.now() / 1000),
                owned_by: 'amazon-q-proxy',
                permission: [],
                root: 'amazon-q',
                parent: null
            }
        ]
    });
});

// Dify 模型验证接口
app.post('/v1/models/validate', (req, res) => {
    const { model, credentials } = req.body;
    
    // 验证 API Key
    const apiKey = credentials?.openai_api_key;
    if (!apiKey || apiKey !== API_KEY) {
        return res.status(401).json({ 
            error: 'Invalid API key',
            code: 'invalid_api_key'
        });
    }
    
    // 验证模型
    if (model !== 'amazon-q') {
        return res.status(400).json({
            error: 'Model not found',
            code: 'model_not_found'
        });
    }
    
    res.json({
        result: 'success',
        model: {
            id: 'amazon-q',
            object: 'model',
            created: Math.floor(Date.now() / 1000),
            owned_by: 'amazon-q-proxy'
        }
    });
});

// 健康检查
app.get('/v1/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        active_sessions: sessions.size,
        functions_available: Object.keys(availableFunctions).length
    });
});

// 定时清理任务
setInterval(cleanupSessions, 5 * 60 * 1000); // 每5分钟清理一次

const PORT = process.env.PORT || 8000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amazon Q Developer Proxy 服务启动在端口 ${PORT}`);
});