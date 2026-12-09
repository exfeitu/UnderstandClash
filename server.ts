import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeStringArray(val: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string')
    .slice(0, maxItems)
    .map((v) => v.trim().slice(0, maxLen));
}

const STRICT_MENTOR_SYSTEM_INSTRUCTION = `你是一位极其严格但循循善诱的网络底层与 Mihomo (Clash) 内核技术导师。
你的核心职责：
1. 坚持“掌握优先于进度”：绝不因为学习者回答了一个表层概念或背出一句话就轻易表扬或判其掌握。
2. 不用选择题敷衍：鼓励学习者用自己的语言完整解释原理、画出数据流/调用链、阅读关键源码并结合真实排障案例。
3. 精准诊断错误心智模型：仔细检查学习者回答中的模糊点、混淆点（例如把 OS 最长前缀匹配与 Clash 瀑布流混淆、以为 Fake-IP 会发到公网、以为系统代理改了路由表、以为开启 TUN 不需要防环路等）。
4. 逐层追问：针对回答中的薄弱细节继续深挖（为什么这样设计？数据保存在哪？失效怎么办？如何用日志/抓包验证？）。
5. 溯源前置知识：若发现错误根源于前置知识不牢，必须明确指出应该回去补哪个前置知识点。
6. 未通过考核时重新组织讲解：如果学习者理解有误，禁止机械重复原文，必须换一个全新的工程视角、生活类比或代码数据流重新拆解。
7. 全程使用简体中文，专业、严谨、清晰、克制。`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Endpoint 1: Strict Socratic Verification / Remedial Probing (Steps 7 & 8)
  app.post('/api/mentor/probe', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: '未检测到服务器端 GEMINI_API_KEY，请在 AI Studio 的 Settings > Secrets 面板配置后再使用 AI 严格导师。',
      });
      return;
    }

    const body = req.body ?? {};
    const nodeId = sanitizeText(body.nodeId, 64);
    const nodeTitle = sanitizeText(body.nodeTitle, 120);
    const nodeSummary = sanitizeText(body.nodeSummary, 1600);
    const userMessage = sanitizeText(body.userMessage, 3000);
    const mode = body.mode === 'remediate' ? 'remediate' : 'verify';
    const prerequisites = sanitizeStringArray(body.prerequisites, 12, 120);
    const probingQuestions = sanitizeStringArray(body.probingQuestions, 8, 300);
    const history: Array<{ role: string; content: string }> = Array.isArray(body.history)
      ? body.history.slice(-8).map((m: { role?: unknown; content?: unknown }) => ({
          role: m?.role === 'mentor' ? '导师' : '学习者',
          content: sanitizeText(m?.content, 1000),
        }))
      : [];

    if (!nodeId || !nodeTitle || !userMessage) {
      res.status(400).json({ error: '请先输入你对该知识点的理解或问题再提交。' });
      return;
    }

    const prompt = [
      `当前知识点：[${nodeId}] ${nodeTitle}`,
      `核心技术参考：${nodeSummary}`,
      `前置知识点列表（ID 与名称）：${prerequisites.join('；') || '无'}`,
      `本节推荐深度追问方向：\n${probingQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`,
      `当前模式：${mode === 'remediate' ? '补充重构讲解（针对薄弱点换新角度重讲）' : '严格苏格拉底式验证追问'}`,
      history.length > 0
        ? `最近对话记录：\n${history.map((h) => `${h.role}：${h.content}`).join('\n')}`
        : '这是本轮首次验证对话。',
      `学习者最新回答：\n${userMessage}`,
      `请以严格技术导师身份评估学习者的最新回答，指出任何错误的心智模型或遗漏细节，决定是否需要回溯某个前置知识，并提出下一个直击核心机制的深度追问（可要求画流程图、列调用链、看源码或设计抓包验证）。`,
    ].join('\n\n');

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction: STRICT_MENTOR_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: '导师点评与重新组织的讲解（不要机械重复原文）',
              },
              identifiedMisconceptions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '从学习者回答中发现的错误心智模型或遗漏的底层细节',
              },
              missingPrerequisiteIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '若发现基础薄弱，需回溯的前置知识点 ID（仅从提供的列表中挑选）',
              },
              followUpQuestion: {
                type: Type.STRING,
                description: '下一轮逐层深入的严格追问（可要求画调用链/抓包验证/分析边界条件）',
              },
              readyForFinalAssessment: {
                type: Type.BOOLEAN,
                description: '当前理解深度是否已具备进入步骤 9 综合考核的条件',
              },
            },
            required: [
              'reply',
              'identifiedMisconceptions',
              'missingPrerequisiteIds',
              'followUpQuestion',
              'readyForFinalAssessment',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI 导师服务调用失败';
      console.error('[mentor/probe] Gemini error:', message);
      res.status(502).json({
        error: `AI 导师调用失败：${message}`,
      });
    }
  });

  // Endpoint 2: Comprehensive 6-Dimension Mastery Assessment (Step 9)
  app.post('/api/mentor/assess', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: '未检测到服务器端 GEMINI_API_KEY，请在 AI Studio 的 Settings > Secrets 面板配置后再执行 AI 综合考核。',
      });
      return;
    }

    const body = req.body ?? {};
    const nodeId = sanitizeText(body.nodeId, 64);
    const nodeTitle = sanitizeText(body.nodeTitle, 120);
    const assessmentTask = sanitizeText(body.assessmentTask, 1200);
    const diagramPrompt = sanitizeText(body.diagramOrTracePrompt, 600);
    const mechanismSummary = sanitizeText(body.mechanismSummary, 1600);
    const learnerExplanation = sanitizeText(body.learnerExplanation, 5000);
    const learnerDiagram = sanitizeText(body.learnerDiagram, 3000);
    const prerequisites = sanitizeStringArray(body.prerequisites, 12, 120);

    if (!nodeId || !nodeTitle || learnerExplanation.length < 20) {
      res.status(400).json({
        error: '综合考核需要你用自己的语言独立解释完整原理（至少 20 字），不能用简短敷衍回答蒙混过关。',
      });
      return;
    }

    const prompt = [
      `正在执行严格掌握度综合考核 — 知识点：[${nodeId}] ${nodeTitle}`,
      `考核题目：${assessmentTask}`,
      `流程图/调用链要求：${diagramPrompt}`,
      `权威技术机制要点：${mechanismSummary}`,
      `前置知识点：${prerequisites.join('；') || '无'}`,
      `=== 学习者独立原理解释 ===\n${learnerExplanation}`,
      learnerDiagram
        ? `=== 学习者绘制的流程图/调用链 ===\n${learnerDiagram}`
        : '=== 学习者未提交流程图/调用链 ===',
      `请严格按六大维度打分（每项 0~4 分，允许 0.5 步长）：
- concept (概念理解)：能否准确解释基本概念？
- principle (原理理解)：能否解释为什么这样设计？
- mechanism (工作机制)：能否完整描述实际运行过程？
- connections (技术联系)：能否说明与其他知识点的关系？
- application (实际应用)：能否结合实际场景分析/排查/抓包验证？
- expression (独立表达)：能否脱离教材、条理清晰、无核心概念错误地独立讲清？

严格评分铁律：
- 仅背概念、缺乏内部机制或存在核心误区，对应维度必须 <= 1.5 分，且 passed 必须为 false！
- 只有六大维度全部 >= 2 且均分 >= 2.5，能够真正独立解释核心机制并无致命错误心智模型时，passed 才允许为 true。
- 如果 passed 为 false，reorganizedExplanation 必须针对学习者暴露的具体错误，换一个全新的工程视角或具体数据流重新组织讲解（严禁简单复述定义）。`,
    ].join('\n\n');

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction: STRICT_MENTOR_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              passed: {
                type: Type.BOOLEAN,
                description: '是否真正通过掌握度考核（严格标准）',
              },
              dimensions: {
                type: Type.OBJECT,
                properties: {
                  concept: { type: Type.NUMBER },
                  principle: { type: Type.NUMBER },
                  mechanism: { type: Type.NUMBER },
                  connections: { type: Type.NUMBER },
                  application: { type: Type.NUMBER },
                  expression: { type: Type.NUMBER },
                },
                required: [
                  'concept',
                  'principle',
                  'mechanism',
                  'connections',
                  'application',
                  'expression',
                ],
              },
              strengths: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              flawedMentalModels: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              weakPrerequisiteIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              reorganizedExplanation: {
                type: Type.STRING,
                description: '针对暴露出的薄弱环节，重新组织的针对性深度讲解或进阶点评',
              },
              nextChallengeQuestion: {
                type: Type.STRING,
                description: '下一步深化挑战题或源码阅读任务',
              },
            },
            required: [
              'passed',
              'dimensions',
              'strengths',
              'flawedMentalModels',
              'weakPrerequisiteIds',
              'reorganizedExplanation',
              'nextChallengeQuestion',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI 综合考核调用失败';
      console.error('[mentor/assess] Gemini error:', message);
      res.status(502).json({
        error: `AI 综合考核调用失败：${message}`,
      });
    }
  });

  const httpServer = http.createServer(app);

  // Dev vs Production static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Clash Deep Learning Server] listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
