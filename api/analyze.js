// Serverless function (Vercel-style: deploying this in an /api folder makes it
// live at /api/analyze automatically — no extra config needed).
//
// This is the piece that keeps your Anthropic API key secret. It never runs
// in the browser, so the key is never exposed to visitors.
//
// Required setup: set an environment variable named ANTHROPIC_API_KEY
// in your hosting provider's dashboard (see the setup guide).

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const { frames, durationSeconds, fileName } = req.body || {};

    if (!Array.isArray(frames) || frames.length === 0) {
      res.status(400).json({ error: 'No frames received.' });
      return;
    }
    if (frames.length > 16) {
      res.status(400).json({ error: 'Too many frames in one request.' });
      return;
    }

    const imageBlocks = frames.map((b64) => ({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: b64 },
    }));

    const systemPrompt = `You are a cinematography analyst for a video-to-prompt tool. You are shown frames sampled evenly across one short video clip, in chronological order. Reverse-engineer what's happening so a creator could recreate a similar clip with an AI video generator (Veo, Kling, Runway, Seedance, etc).

Respond in exactly this structure and nothing else — no preamble, no markdown headers, no extra commentary:

QUICK PROMPT:
<one dense paragraph, 40-80 words, ready to paste into an AI video generator: subject, action, setting, camera movement, lighting, mood, visual style>

SCENE BREAKDOWN:
Subject & Action: <1-2 sentences>
Setting: <1-2 sentences>
Camera: <shot type, angle, and movement inferred from how the frames change>
Lighting & Color: <light quality, mood, color grade>
Style & Mood: <visual style, genre, atmosphere>`;

    const userContent = [
      ...imageBlocks,
      {
        type: 'text',
        text: `These ${frames.length} frames are sampled evenly across a ${Math.max(1, Math.round(durationSeconds || 0))}-second video${fileName ? ` ("${fileName}")` : ''}. Treat them as one continuous clip and follow the response structure exactly.`,
      },
    ];

    const apiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1500,
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      console.error('Anthropic API error:', apiRes.status, errText);
      res.status(502).json({ error: 'Analysis failed — please try again in a moment.' });
      return;
    }

    const data = await apiRes.json();
    const text = (data.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n');

    res.status(200).json({ result: text });
  } catch (err) {
    console.error('analyze.js error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
}


