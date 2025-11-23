/* eslint-disable @typescript-eslint/no-explicit-any */
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import OpenAI from 'openai';
import path from 'path';
import { fileURLToPath } from 'url';
import { saveCallSession, getAllCallSessions, getCallSessionById, type CallSession } from './database.js';
import { getCustomerInstructions, getPersonaByName } from './customer-persona.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type Message = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

dotenv.config();

const app = express();
const port = 3001;

// Middleware
app.use(cors());
app.use(express.json());
// Note: we are not serving a static SPA folder here

// Initialize OpenAI client (prefer server key, fallback to Vite key if present)
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || process.env.VITE_OPENAI_API_KEY,
});

// Simple root page
app.get('/', (_req, res) => {
  res.send('<!DOCTYPE html><html><body><h3>Neighborly Backend</h3><p>Visit <a href="/admin">/admin</a> to run the call simulation.</p></body></html>');
});

// Admin call simulator (Start/End, uses Realtime via WebRTC and feeds transcript for nudges)
app.get('/admin', (_req, res) => {
  res.send(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Neighborly Call Simulator</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif; background: linear-gradient(180deg,#f8fafc,#eef2ff); color:#0f172a; margin:0; padding:24px; }
    .header { text-align:center; margin-bottom:16px; }
    .header h1 { margin:0; font-size:20px; font-weight:700; background: linear-gradient(90deg,#5b67f1,#a78bfa); -webkit-background-clip:text; background-clip:text; color:transparent; }
    .sub { margin:4px 0 0; color:#64748b; font-size:12px; }
    .card { background:#ffffff; border:1px solid #e5e7eb; border-radius:12px; padding:16px; box-shadow:0 4px 16px rgba(0,0,0,.04); }
    .row { display: flex; align-items: center; gap: 12px; margin: 8px 0; }
    .spacer { flex: 1; }
    .btn { background: #5b67f1; color: #fff; border: 0; padding: 10px 14px; border-radius: 8px; cursor: pointer; box-shadow:0 1px 2px rgba(0,0,0,.08); }
    .btn:hover { filter: brightness(0.96); }
    .btn[disabled] { opacity: .6; cursor: not-allowed; }
    .btn-outline { background:#ffffff; color:#111827; border:1px solid #e5e7eb; }
    .btn-ghost { background:transparent; color:#374151; }
    .muted { color: #64748b; font-size: 12px; }
    .muted.small { font-size: 12px; }
    .muted.xs { font-size: 11px; }
    .log-title { margin-top: 8px; }
    .log { background:#0b1220; color:#e5e7eb; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-radius: 8px; padding: 12px; height: 220px; overflow: auto; font-size: 12px; border:1px solid #111827; }
    .status { display: inline-block; padding: 6px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; margin-left: 8px; border:1px solid transparent; }
    .status.active { background: #10b981; color: white; }
    .status.inactive { background: #94a3b8; color: white; }
  </style>
 </head>
 <body>
   <div class="header">
     <h1>Neighborly Call Simulator</h1>
     <div class="sub">WebRTC voice agent + real-time nudge generation</div>
   </div>
   <div class="card">
     <div class="row">
       <div class="muted small">Customer Persona</div><div class="spacer"></div>
       <button class="btn btn-outline" id="personaDefault">🎯 Default (Erin - Challenging)</button>
       <button class="btn btn-outline" id="personaEasy">✅ Easy Customer (Mike - Says Yes)</button>
     </div>
     <div class="row">
       <span class="muted xs" id="personaDesc">Default: Erin Pacini - Price-sensitive, demands 10-15% discount to proceed</span>
     </div>
   </div>
   <div class="card">
     <div class="row">
       <div class="muted small">Controls</div><div class="spacer"></div>
       <button class="btn" id="startBtn">Start Call</button>
       <button class="btn btn-outline" id="endBtn" disabled>End Call</button>
       <button class="btn btn-ghost" id="clearBtn">Clear Log</button>
     </div>
     <div class="row">
       <span class="muted small">Status:</span>
       <span class="status inactive" id="sttStatus">STT: Inactive</span>
       <span class="status inactive" id="transcriptStatus">Transcript: 0 turns</span>
       <span class="status inactive" id="nudgesStatus">Nudges: 0 pending</span>
       <div class="spacer"></div>
       <span class="muted xs">Tip: keep this tab focused and allow microphone access.</span>
     </div>
     <div class="row log-title"><span class="muted small">Event Log</span></div>
     <div class="log" id="log"></div>
   </div>

   <script>
    const logEl = document.getElementById('log');
    const sttStatusEl = document.getElementById('sttStatus');
    const transcriptStatusEl = document.getElementById('transcriptStatus');
    const nudgesStatusEl = document.getElementById('nudgesStatus');
    const clearBtn = document.getElementById('clearBtn');
    
    let transcriptCount = 0;
    
    function log(msg) { 
      const div = document.createElement('div'); 
      div.textContent = msg; 
      logEl.appendChild(div); 
      logEl.scrollTop = logEl.scrollHeight; 
    }
    
    function updateStatus() {
      fetch('/api/nudges/latest')
        .then(r => r.json())
        .then(data => {
          const count = data.nudges?.length || 0;
          nudgesStatusEl.textContent = 'Nudges: ' + count + ' pending';
          nudgesStatusEl.className = 'status ' + (count > 0 ? 'active' : 'inactive');
        })
        .catch(() => {});
    }

    clearBtn.addEventListener('click', () => { logEl.innerHTML = ''; });
    
    // Persona selection
    let selectedPersona = 'default';
    const personaDefaultBtn = document.getElementById('personaDefault');
    const personaEasyBtn = document.getElementById('personaEasy');
    const personaDescEl = document.getElementById('personaDesc');
    
    function selectPersona(persona) {
      selectedPersona = persona;
      if (persona === 'easy') {
        personaDefaultBtn.classList.remove('btn');
        personaDefaultBtn.classList.add('btn-outline');
        personaEasyBtn.classList.remove('btn-outline');
        personaEasyBtn.classList.add('btn');
        personaDescEl.textContent = 'Easy: Mike Johnson - Enthusiastic buyer, says yes to everything, budget not a concern';
      } else {
        personaDefaultBtn.classList.remove('btn-outline');
        personaDefaultBtn.classList.add('btn');
        personaEasyBtn.classList.remove('btn');
        personaEasyBtn.classList.add('btn-outline');
        personaDescEl.textContent = 'Default: Erin Pacini - Price-sensitive, demands 10-15% discount to proceed';
      }
    }
    
    personaDefaultBtn.addEventListener('click', () => selectPersona('default'));
    personaEasyBtn.addEventListener('click', () => selectPersona('easy'));
    
    // Set default
    selectPersona('default');
    
    setInterval(updateStatus, 2000);

    let pc = null;
    let dc = null; // data channel for oai events
    let bufferText = '';

    async function startCall() {
      try {
        document.getElementById('startBtn').disabled = true;
        document.getElementById('endBtn').disabled = false;
        log('Starting call session...');
        
        // Start call session first (required for nudge generation)
        try {
          const sessionResp = await fetch('/api/call/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customerPhone: 'admin-test',
              customerData: { firstName: 'Admin', lastName: 'Test', zipcode: '00000', phone: 'admin-test' }
            })
          });
          if (sessionResp.ok) {
            const sessionData = await sessionResp.json();
            log('[Call Session] Started: ' + sessionData.callId);
          } else {
            log('[Warning] Call session start failed, but continuing...');
          }
        } catch (err) {
          log('[Warning] Failed to start call session: ' + (err.message || err));
        }
        
        log('Creating ephemeral key...');
        const ephemeralKey = await fetch('https://api.openai.com/v1/realtime/sessions', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + (await fetch('/api/openai-key').then(r => r.text())),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'gpt-4o-realtime-preview',
            voice: 'verse'
          })
        }).then(r => r.json());
        
        if (!ephemeralKey.client_secret?.value) throw new Error('No ephemeral key');

        pc = new RTCPeerConnection();
        pc.ontrack = (e) => {
          const el = document.createElement('audio');
          el.autoplay = true; el.playsInline = true; el.srcObject = e.streams[0];
          document.body.appendChild(el);
        };

        // Mic
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        mic.getAudioTracks().forEach(tr => pc.addTrack(tr, mic));

        // Data channel for events
        dc = pc.createDataChannel('oai-events');
        dc.onmessage = (e) => {
          try {
            const evt = JSON.parse(e.data);
            
            // Log all events for debugging
            if (evt.type && !evt.type.includes('.delta')) {
              log('[Event] ' + evt.type);
            }
            
            // Accumulate assistant text across possible delta event shapes
            if (evt.type === 'response.audio_transcript.delta' && evt.delta) {
              bufferText += evt.delta;
            } else if (evt.type === 'response.text.delta' && evt.delta) {
              bufferText += evt.delta;
            } else if (evt.type === 'response.function_call_arguments.delta' && evt.delta) {
              bufferText += evt.delta;
            } else if (evt.type === 'conversation.item.created' && evt.item?.content?.[0]?.transcript) {
              // Sometimes transcript comes as complete item
              bufferText = evt.item.content[0].transcript;
            }
            
            // Handle completion events
            if (evt.type === 'response.done' || evt.type === 'response.audio_transcript.done' || evt.type === 'conversation.item.completed') {
              const txt = bufferText.trim();
              if (txt) {
                fetch('/api/transcript/append', {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ role: 'assistant', content: txt })
                }).then(() => {
                  log('[Sent] Assistant turn to server');
                  transcriptCount++;
                  transcriptStatusEl.textContent = 'Transcript: ' + transcriptCount + ' turns';
                  transcriptStatusEl.className = 'status active';
                  setTimeout(updateStatus, 500);
                });
                log('🤖 Assistant: ' + txt);
              }
              bufferText = '';
            }
          } catch (err) {
            log('[Error] Data channel: ' + (err.message || err));
          }
        };

        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
        await pc.setLocalDescription(offer);

        const ans = await fetch('https://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + ephemeralKey.client_secret.value, 'Content-Type': 'application/sdp' },
          body: offer.sdp || ''
        });
        if (!ans.ok) throw new Error('Realtime answer failed');
        const answer = { type: 'answer', sdp: await ans.text() };
        await pc.setRemoteDescription(answer);
        log('Call active');

        // Fetch persona instructions from server
        const personaResp = await fetch('/api/persona/instructions?persona=' + selectedPersona);
        const personaData = await personaResp.json();
        
        // Update session with customer persona instructions (persistent for entire session)
        const sessionUpdate = {
          type: 'session.update',
          session: {
            instructions: personaData.instructions,
            modalities: ['audio', 'text'],
            turn_detection: {
              type: 'server_vad'
            }
          }
        };
        
dc.onopen = () => {
  // First update the session with persona
  dc.send(JSON.stringify(sessionUpdate));
  log('Persona set: ' + selectedPersona);
  
  // Then trigger first response to start conversation
  setTimeout(() => {
    dc.send(JSON.stringify({ type: 'response.create' }));
  }, 500);
};

// Also seed transcript for nudges immediately
fetch('/api/transcript/append', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'assistant', content: 'Hi, I am calling to schedule a dryer vent inspection.' }) });

// Browser STT for user to feed transcript (nudges); audio already goes to model via mic
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const sr = new SR();
  sr.continuous = true;
  sr.interimResults = false;
  sr.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      if (ev.results[i].isFinal) {
        const txt = ev.results[i][0].transcript.trim();
        if (txt) {
          fetch('/api/transcript/append', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: 'user', content: txt })
          }).then(() => {
            log('[Sent] User turn to server');
            transcriptCount++;
            transcriptStatusEl.textContent = 'Transcript: ' + transcriptCount + ' turns';
            transcriptStatusEl.className = 'status active';
            setTimeout(updateStatus, 500);
          });
          log('👤 You: ' + txt);
        }
      }
    }
  };
  sr.onerror = (err) => log('[STT Error] ' + err.error);
  sr.onend = () => {
    log('[STT] Ended, restarting...');
    try { sr.start(); } catch (e) { }
  };
  sr.start();
  log('[STT] Started - speak now!');
  sttStatusEl.textContent = 'STT: Active';
  sttStatusEl.className = 'status active';
} else {
  log('SpeechRecognition not available; nudges will consider assistant lines only.');
}
      } catch (e) {
  log('Error: ' + (e && e.message ? e.message : e));
  document.getElementById('startBtn').disabled = false;
  document.getElementById('endBtn').disabled = true;
}
    }

async function endCall() {
  document.getElementById('startBtn').disabled = false;
  document.getElementById('endBtn').disabled = true;
  if (pc) { try { pc.close(); } catch { } pc = null; }
  if (dc) { try { dc.close(); } catch { } dc = null; }
  sttStatusEl.textContent = 'STT: Inactive';
  sttStatusEl.className = 'status inactive';

  // End call session
  try {
    await fetch('/api/call/end', { method: 'POST' });
    log('[Call Session] Ended');
  } catch (err) {
    log('[Warning] Failed to end call session: ' + (err.message || err));
  }

  log('Call ended');
}

document.getElementById('startBtn').addEventListener('click', startCall);
document.getElementById('endBtn').addEventListener('click', endCall);
</script>
  </body>
  </html>
    `);
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Persona instructions endpoint
app.get('/api/persona/instructions', (req, res) => {
  try {
    const personaName = req.query.persona as string || 'default';
    const persona = getPersonaByName(personaName);
    const instructions = getCustomerInstructions(persona);
    res.json({ instructions });
  } catch (error) {
    console.error('[Persona] Error:', error);
    res.status(500).json({ error: 'Failed to get persona instructions' });
  }
});

// OpenAI API key endpoint (for client-side ephemeral key creation)
app.get('/api/openai-key', (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY || process.env.VITE_OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(500).send('OpenAI API key not configured');
  }
  res.send(apiKey);
});

// Store latest response for frontend polling
let latestResponse: string | null = null;

// Chat endpoint - processes LLM requests and stores response
app.post('/api/chat', async (req, res) => {
  try {
    const { message } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const systemPrompt = `You are a helpful assistant for a customer service application.
      Keep responses concise(1 - 2 sentences max) and professional.`;

    const messages: Message[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: message }
    ];

    const completion = await openai.chat.completions.create({
      model: "gpt-3.5-turbo",
      messages,
      max_tokens: 100,
      temperature: 0.7,
    });

    const reply = completion.choices[0]?.message?.content?.trim() || "Sorry, I couldn't process that.";

    latestResponse = reply;
    res.json({ reply });
  } catch (error) {
    console.error('LLM API error:', error);
    res.status(500).json({ error: 'Failed to process request' });
  }
});

// Ephemeral token for OpenAI Realtime (WebRTC) sessions
// Returns a short-lived client token the browser can use to establish a direct WebRTC session
app.post('/api/realtime/token', async (_req, res) => {
  try {
    const serverKey = process.env.OPENAI_API_KEY || process.env.VITE_OPENAI_API_KEY;
    if (!serverKey) {
      return res.status(500).json({ error: 'Missing OPENAI_API_KEY' });
    }

    const sessionResp = await fetch('https://api.openai.com/v1/realtime/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serverKey} `,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-realtime-preview',
        voice: 'verse',
        modalities: ['audio', 'text'],
        instructions: "You are a mid-income homeowner calling a customer service representative because you want a dryer vent safety inspection only today. You are a realistic human: you listen carefully to what the CSR says, think about it, sometimes hesitate, and then decide based on safety, convenience, and price. You are concerned about fire risk and that the dryer is taking longer to dry clothes, but you are not yet asking for any cleaning or bundles. You care about price and will naturally ask about discounts or a better price when the CSR mentions pricing (e.g., do you have any discounts? or is that the best you can do?), but you only push 1-2 times, not endlessly. Sometimes you are open to cleaning or add-on services if the CSR clearly explains the value; other times you prefer to start with inspection only and think about cleaning later. Always role-play strictly as the customer, speaking only in English. Do not adopt the CSR persona. Keep replies conversational, natural, and concise (<=2 sentences). Let the CSR lead any additional services or upsells and react realistically (sometimes agreeing, sometimes delaying or declining) based on price, convenience, and safety. Begin the conversation with: 'Hi, is this Neighborly? I am calling to schedule a dryer vent inspection.'",
        // Keep default instructions concise – the client will send a response.create with first line
        // You can enrich here if you want the agent to always follow a persona
      }),
    });

    if (!sessionResp.ok) {
      const text = await sessionResp.text();
      return res.status(500).json({ error: 'Failed to create realtime session', details: text });
    }

    const session = await sessionResp.json();
    const token = session?.client_secret?.value;
    if (!token) {
      return res.status(500).json({ error: 'Realtime token missing in response' });
    }
    res.json({ token });
  } catch (err) {
    console.error('Realtime token error:', err);
    res.status(500).json({ error: 'Failed to create realtime token' });
  }
});

type Nudge = {
  id: string;
  type: 'upsell' | 'cross_sell' | 'tip';
  title: string;
  body: string;
  priority: 1 | 2 | 3;
  strategyKey?: string;
  strategy_id?: string; // New field for explicit strategy identification
};

// Service Catalog Types
type Service = {
  id: string;
  name: string;
  kind: 'core' | 'upsell' | 'cross_sell' | 'maintenance';
  maxDiscountPercent?: number; // optional, <= MAX_DISCOUNT_PERCENT
};

// Basic service catalog derived from existing appointment service names.
// NOTE: No prices are included here; the LLM is instructed not to invent prices.
// maxDiscountPercent is an UPPER BOUND; actual discounts should never exceed MAX_DISCOUNT_PERCENT.
const SERVICE_CATALOG: Service[] = [
  { id: 'dryer_vent_cleaning', name: 'Dryer Vent Cleaning', kind: 'upsell', maxDiscountPercent: 10 },
  { id: 'hvac_duct_cleaning', name: 'HVAC Duct Cleaning', kind: 'cross_sell', maxDiscountPercent: 10 },
  { id: 'safety_inspection', name: 'Safety Inspection', kind: 'upsell', maxDiscountPercent: 10 },
  { id: 'annual_maintenance', name: 'Annual Maintenance', kind: 'maintenance', maxDiscountPercent: 10 },
];

function buildServiceCatalogContext(): string {
  return `
AVAILABLE SERVICES & DISCOUNT RULES(only suggest services from this list, and refer to them by name):
${SERVICE_CATALOG
      .map((s) => {
        const discountText = s.maxDiscountPercent
          ? ` - max discount: ${s.maxDiscountPercent}%`
          : '';
        return `- ${s.name} [${s.kind}]${discountText}`;
      })
      .join('\n')
    } `;
}

// Lead Scoring & Discount Constants
const LEAD_SCORE_MIN = 1.0;
const LEAD_SCORE_MAX = 9.4; // Hard limit - score never exceeds 9.4
const MAX_DISCOUNT_PERCENT = 10; // Absolute cap on any suggested discount

// Lead Scoring Types
type CustomerHistory = {
  totalBookings: number;
  cancelledBookings: number;
  avgTicketSize: number;
  lastBookingDate: Date;
  bookingDates: Date[];
};

type LeadScoreAdjustment = {
  delta: number;
  reason: string;
  timestamp: string;
};

type LeadScore = {
  score: number;
  baseScore: number;
  adjustments: LeadScoreAdjustment[];
  lastUpdated: string;
};

type ConversationSignal = {
  urgency: number; // 0-1
  budgetReady: number; // 0-1
  decisionPower: number; // 0-1
  timeline: number; // 0-1
  sentiment: 'positive' | 'neutral' | 'negative';
};

// Appointment Types
type Appointment = {
  id: string;
  date: Date;
  timeSlot: string;
  service: string;
  status: 'pending' | 'past' | 'cancelled';
  customerPhone: string;
  notes?: string;
};



// In-memory stores for cross-app polling
const transcriptTurns: Array<{ role: string; content: string }> = [];
type ServerNudge = Nudge & { sid: string; createdAt: number };
let pendingNudges: ServerNudge[] = [];
let nudgeCounter = 0;
// Track recently shown nudges to allow re-showing after 60 seconds
const recentlyShownNudges = new Map<string, number>(); // title -> timestamp
const recentNudgesDetails: Nudge[] = [];

// Strategy-level de-duplication across a single call. The key is a
// normalized representation of the underlying idea (e.g. "bundle
// inspection + cleaning"), so that small wording changes or different
// titles don't cause repeated nudges with the same meaning.
const recentNudgeStrategyKeys = new Map<string, number>(); // strategyKey -> timestamp (per call)

function computeNudgeStrategyKey(n: Nudge): string {
  // 1. Prefer explicit strategy_id from LLM if available
  if (n.strategy_id) {
    return n.strategy_id.toLowerCase().trim();
  }

  // 2. Fallback to legacy strategyKey
  const explicit = n.strategyKey;
  if (explicit && typeof explicit === 'string') {
    return explicit.toLowerCase().trim();
  }

  // 3. Fallback to content-based normalization
  const text = `${n.type || ''} ${n.title || ''} ${n.body || ''} `.toLowerCase();
  const tokens = text
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort();

  return tokens.join(' ');
}

// Lead Scoring State
let currentLeadScore: LeadScore | null = null;
let transcriptTurnCount = 0;
let currentCustomerPhone: string | null = null;

// Appointments State
const customerAppointments = new Map<string, Appointment[]>();

// Call Session State
const callSessions = new Map<string, CallSession>();
let currentCallId: string | null = null;
let callStartTime: Date | null = null;
let currentCustomerData: { firstName: string; lastName: string; zipcode: string; phone: string } | null = null;

// Mock Customer History Service
function getCustomerHistory(phone: string): CustomerHistory {
  // Use phone number as seed for consistent mock data
  const seed = phone.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  // Simple deterministic RNG based on phone number
  let rngState = seed;
  const rng = (max: number) => {
    rngState = (rngState * 9301 + 49297) % 233280;
    return Math.floor((rngState / 233280) * max);
  };

  const totalBookings = 3 + (rng(6) % 6); // 3-8 bookings
  const cancelledBookings = Math.floor(rng(3)); // 0-2 cancellations
  const avgTicketSize = 150 + (rng(250)); // $150-$400

  // Generate booking dates (last 90-365 days)
  const bookingDates: Date[] = [];
  const now = new Date();
  for (let i = 0; i < totalBookings; i++) {
    const daysAgo = 90 + (rng(275)); // 90-365 days ago
    const bookingDate = new Date(now);
    bookingDate.setDate(bookingDate.getDate() - daysAgo);
    bookingDates.push(bookingDate);
  }

  // Sort by date (most recent first)
  bookingDates.sort((a: Date, b: Date) => b.getTime() - a.getTime());

  return {
    totalBookings,
    cancelledBookings,
    avgTicketSize,
    lastBookingDate: bookingDates[0] || new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000),
    bookingDates,
  };
}

// Calculate Initial Lead Score from Customer History
function calculateInitialLeadScore(history: CustomerHistory): { score: number; factors: Record<string, number> } {
  let baseScore = 5.0;
  const factors: Record<string, number> = {};

  // Bookings component: +0.5 per booking (max +2.0)
  const bookingsComponent = Math.min(history.totalBookings * 0.5, 2.0);
  baseScore += bookingsComponent;
  factors.bookings = bookingsComponent;

  // Cancellation penalty: -0.5 per 10% rate (max -2.0)
  const cancellationRate = history.totalBookings > 0
    ? (history.cancelledBookings / history.totalBookings) * 100
    : 0;
  const cancellationPenalty = Math.min((cancellationRate / 10) * 0.5, 2.0);
  baseScore -= cancellationPenalty;
  factors.cancellations = -cancellationPenalty;

  // Ticket size boost: +0.1 per $50 above $100 (max +1.5)
  const ticketSizeBoost = Math.min(((history.avgTicketSize - 100) / 50) * 0.1, 1.5);
  baseScore += ticketSizeBoost;
  factors.ticketSize = ticketSizeBoost;

  // Recency bonus: +0.3 per booking in last 90 days (max +1.5)
  const now = new Date();
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const recentBookings = history.bookingDates.filter((date: Date) => date >= ninetyDaysAgo).length;
  const recencyBonus = Math.min(recentBookings * 0.3, 1.5);
  baseScore += recencyBonus;
  factors.recency = recencyBonus;

  // Engagement: +0.2 per booking in last year (max +1.0)
  const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
  const yearlyBookings = history.bookingDates.filter((date: Date) => date >= oneYearAgo).length;
  const engagementBonus = Math.min(yearlyBookings * 0.2, 1.0);
  baseScore += engagementBonus;
  factors.engagement = engagementBonus;

  // Clamp between LEAD_SCORE_MIN and LEAD_SCORE_MAX (hard limit at 9.4)
  const finalScore = Math.max(LEAD_SCORE_MIN, Math.min(LEAD_SCORE_MAX, baseScore));

  return {
    score: Math.round(finalScore * 10) / 10, // Round to 1 decimal
    factors,
  };
}

// Build comprehensive customer context for nudge generation
function buildCustomerContext(phone: string): string {
  if (!phone) return '';

  const history = getCustomerHistory(phone);
  const appointments = getCustomerAppointments(phone);
  const now = new Date();

  // Calculate cancellation rate
  const cancellationRate = history.totalBookings > 0
    ? Math.round((history.cancelledBookings / history.totalBookings) * 100)
    : 0;

  // Determine service pattern
  const daysSinceLastBooking = history.lastBookingDate
    ? Math.floor((now.getTime() - history.lastBookingDate.getTime()) / (1000 * 60 * 60 * 24))
    : Infinity;
  let servicePattern = 'New customer';
  if (history.totalBookings > 0) {
    if (daysSinceLastBooking < 90) {
      servicePattern = 'Regular customer';
    } else if (daysSinceLastBooking < 180) {
      servicePattern = 'Occasional customer';
    } else {
      servicePattern = 'Infrequent customer';
    }
  }

  // Get pending appointments
  const pendingApps = appointments.filter(a => a.status === 'pending');
  const pastApps = appointments.filter(a => a.status === 'past').slice(0, 5); // Last 5 past services
  const cancelledApps = appointments.filter(a => a.status === 'cancelled');

  // Format pending appointments
  const pendingList = pendingApps.length > 0
    ? pendingApps.map(a => {
      const dateStr = a.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `- ${a.service} on ${dateStr} at ${a.timeSlot} `;
    }).join('\n')
    : 'None';

  // Format past services
  const pastList = pastApps.length > 0
    ? pastApps.map(a => {
      const dateStr = a.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      return `- ${a.service} on ${dateStr} `;
    }).join('\n')
    : 'None';

  // Format cancelled appointments
  const cancelledList = cancelledApps.length > 0
    ? cancelledApps.map(a => {
      const dateStr = a.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `- ${a.service} was cancelled on ${dateStr} `;
    }).join('\n')
    : 'None';

  // Build behavioral insights
  const insights: string[] = [];
  if (cancellationRate > 30) {
    insights.push('High cancellation rate → Focus on value/trust building');
  }
  if (history.avgTicketSize > 250) {
    insights.push('High avg ticket → Suggest premium services');
  } else if (history.avgTicketSize < 150) {
    insights.push('Low avg ticket → Focus on basic services first');
  }
  if (servicePattern === 'Regular customer') {
    insights.push('Regular customer → Focus on upsell/cross-sell');
  } else if (servicePattern === 'New customer') {
    insights.push('New customer → Focus on building relationship');
  }

  const insightsList = insights.length > 0 ? insights.join('\n') : 'Standard approach recommended';

  // Format last service date
  const lastServiceDate = history.lastBookingDate
    ? history.lastBookingDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Never';

  return `
CUSTOMER HISTORY:
- Total Bookings: ${history.totalBookings}
- Cancelled: ${history.cancelledBookings} (${cancellationRate}% cancellation rate)
- Average Ticket Size: $${history.avgTicketSize}
- Last Service: ${lastServiceDate}
- Service Pattern: ${servicePattern}

UPCOMING APPOINTMENTS:
${pendingList}

PAST SERVICES:
${pastList}

CANCELLED APPOINTMENTS:
${cancelledList}

BEHAVIORAL INSIGHTS:
${insightsList} `;
}

// Mock Appointment Generation Service
function getCustomerAppointments(phone: string): Appointment[] {
  // Check if already generated and cached
  if (customerAppointments.has(phone)) {
    return customerAppointments.get(phone)!;
  }

  // Get customer history
  const history = getCustomerHistory(phone);
  const appointments: Appointment[] = [];
  const now = new Date();

  // Use same RNG seed for consistency
  const seed = phone.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  let rngState = seed;
  const rng = (max: number) => {
    rngState = (rngState * 9301 + 49297) % 233280;
    return Math.floor((rngState / 233280) * max);
  };

  // Service types pool
  const serviceTypes = ['Dryer Vent Cleaning', 'HVAC Duct Cleaning', 'Safety Inspection', 'Annual Maintenance'];
  // Time slots pool
  const timeSlots = ['8:00 AM - 10:00 AM', '10:00 AM - 12:00 PM', '1:00 PM - 3:00 PM', '3:00 PM - 5:00 PM'];

  // Generate PAST appointments from booking dates
  history.bookingDates.forEach((bookingDate: Date, index: number) => {
    appointments.push({
      id: `past - ${phone} -${index} `,
      date: new Date(bookingDate),
      timeSlot: timeSlots[rng(timeSlots.length)],
      service: serviceTypes[rng(serviceTypes.length)],
      status: 'past',
      customerPhone: phone,
    });
  });

  // Generate CANCELLED appointments
  for (let i = 0; i < history.cancelledBookings; i++) {
    // Cancelled dates should be in the past (30-180 days ago)
    const daysAgo = 30 + rng(150);
    const cancelledDate = new Date(now);
    cancelledDate.setDate(cancelledDate.getDate() - daysAgo);

    appointments.push({
      id: `cancelled - ${phone} -${i} `,
      date: cancelledDate,
      timeSlot: timeSlots[rng(timeSlots.length)],
      service: serviceTypes[rng(serviceTypes.length)],
      status: 'cancelled',
      customerPhone: phone,
    });
  }

  // Generate PENDING appointments (1-3 future appointments, 1-30 days from now)
  const pendingCount = 1 + rng(3); // 1-3 pending appointments
  for (let i = 0; i < pendingCount; i++) {
    const daysAhead = 1 + rng(30); // 1-30 days from now
    const pendingDate = new Date(now);
    pendingDate.setDate(pendingDate.getDate() + daysAhead);

    appointments.push({
      id: `pending - ${phone} -${i} `,
      date: pendingDate,
      timeSlot: timeSlots[rng(timeSlots.length)],
      service: serviceTypes[rng(serviceTypes.length)],
      status: 'pending',
      customerPhone: phone,
    });
  }

  // Sort appointments by date (newest first for pending, oldest first for past)
  appointments.sort((a: Appointment, b: Appointment) => {
    if (a.status === 'pending' && b.status === 'pending') {
      return a.date.getTime() - b.date.getTime(); // Future appointments: earliest first
    }
    if (a.status === 'past' && b.status === 'past') {
      return b.date.getTime() - a.date.getTime(); // Past appointments: newest first
    }
    if (a.status === 'cancelled' && b.status === 'cancelled') {
      return b.date.getTime() - a.date.getTime(); // Cancelled: newest first
    }
    return 0;
  });

  // Cache the appointments
  customerAppointments.set(phone, appointments);

  return appointments;
}

async function analyzeSentiment(text: string): Promise<{ sentiment: 'positive' | 'neutral' | 'negative'; score: number }> {
  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content:
            'Analyze the sentiment of the given text. Respond with ONLY a JSON object: {"sentiment": "positive" | "neutral" | "negative", "score": 0.0 to 1.0}. Score: 0.0-0.3 = negative, 0.4-0.6 = neutral, 0.7-1.0 = positive.',
        },
        {
          role: 'user',
          content: text,
        }
      ],
      max_tokens: 50,
    });

    const response = completion.choices[0]?.message?.content?.trim() || '{"sentiment":"neutral","score":0.5}';
    const parsed = JSON.parse(response);

    let sentiment: 'positive' | 'neutral' | 'negative' = parsed.sentiment || 'neutral';
    const score = typeof parsed.score === 'number' ? parsed.score : 0.5;

    if (score < 0.4) sentiment = 'negative';
    else if (score > 0.6) sentiment = 'positive';
    else sentiment = 'neutral';

    return { sentiment, score };
  } catch (error) {
    console.error('[Sentiment] Analysis error:', error);
    return { sentiment: 'neutral', score: 0.5 };
  }
}

// Analyze Conversation for Lead Score Updates
async function analyzeConversationForScore(
  recentTurns: Array<{ role: string; content: string }>,
  currentScore: number
): Promise<{ delta: number; reason: string }> {
  try {
    const systemPrompt = `You are a sales intelligence system analyzing conversation signals to adjust lead scores.

Analyze the conversation for buying signals and return a score adjustment(-1.0 to + 1.0).

SIGNALS TO DETECT:
- Urgency: "today", "asap", "urgent", "immediately", "right away" → positive
  - Budget readiness: "afford", "budget", "price", "cost", "how much", "worth it" → positive
    - Decision - making power: "I decide", "my call", "I'll book" → positive; "need to check", "my wife/husband", "let me think" → negative
      - Timeline: "this week", "soon", "asap" → positive; "maybe later", "next year", "not sure" → negative
        - Negative signals: "too expensive", "not interested", "maybe later", "I'll pass" → negative

SCORING GUIDELINES:
- No customer should receive a perfect 10 or 0 score
  - Maximum achievable score is 9.5
    - Minimum possible score is 1.5

Return JSON: { "delta": number, "reason": string }
- delta: -1.0 to + 1.0(how much to adjust score)
  - reason: brief explanation(max 50 chars)

Be conservative - only adjust if signals are clear.`;

    const conversationText = recentTurns
      .map(t => `${t.role}: ${t.content} `)
      .join('\n');

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Current lead score: ${currentScore.toFixed(1)}/10\n\nConversation:\n${conversationText}\n\nAnalyze and return JSON with delta and reason.` }
      ],
      max_tokens: 150,
    });

    const text = completion.choices[0]?.message?.content?.trim() || '';

    // Robust JSON parsing: handle markdown fences and partial JSON
    function parseLeadScoreJsonSafely(s: string): any | null {
      if (!s) return null;

      // Strip markdown ```json fences and backticks
      let cleaned = s.replace(/```(?:json)?\r?\n?/gi, '').replace(/```/g, '').trim();

      // First try direct parse
      try {
        return JSON.parse(cleaned);
      } catch (e) {
        void e;
      }

      // Try to locate first JSON object block
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        const candidate = match[0];
        try {
          return JSON.parse(candidate);
        } catch (err) {
          console.error('[Lead Score] JSON candidate parse failed:', err);
          console.error('[Lead Score] Candidate preview:', candidate.substring(0, 800));
          return null;
        }
      }

      // Last-resort: strip surrounding quotes/backticks and try again
      cleaned = cleaned.replace(/^['"`\s]+|['"`\s]+$/g, '');
      try {
        return JSON.parse(cleaned);
      } catch (err) {
        console.error('[Lead Score] Final parse attempt failed:', err);
        console.error('[Lead Score] Raw response preview:', s.substring(0, 800));
        return null;
      }
    }

    const parsed = parseLeadScoreJsonSafely(text);
    if (!parsed) {
      throw new Error('Lead score analysis did not return valid JSON');
    }

    // Clamp delta to -1.0 to +1.0
    const delta = Math.max(-1.0, Math.min(1.0, parseFloat(parsed.delta) || 0));
    const reason = parsed.reason || 'Conversation analysis';

    return { delta, reason };
  } catch (error) {
    console.error('[Lead Score] Conversation analysis error:', error);
    return { delta: 0, reason: 'Analysis error' };
  }
}

// Lead Score API Endpoints
app.post('/api/lead-score/calculate', async (req, res) => {
  try {
    const { phone } = req.body as { phone: string };
    if (!phone || typeof phone !== 'string') {
      return res.status(400).json({ error: 'Phone number required' });
    }

    const history = getCustomerHistory(phone);
    const { score, factors } = calculateInitialLeadScore(history);

    currentLeadScore = {
      score,
      baseScore: score,
      adjustments: [],
      lastUpdated: new Date().toISOString(),
    };

    // Track current customer phone for nudge generation context
    currentCustomerPhone = phone;

    console.log(`[Lead Score] Calculated initial score: ${score}/10 for phone ${phone}`);
    res.json({ score, factors, history });
  } catch (error) {
    console.error('[Lead Score] Calculate error:', error);
    res.status(500).json({ error: 'Failed to calculate lead score' });
  }
});

app.get('/api/lead-score/current', (_req, res) => {
  if (!currentLeadScore) {
    return res.json({ score: null, baseScore: null, adjustments: [] });
  }
  res.json(currentLeadScore);
});

// Appointments API Endpoint
app.get('/api/appointments', (req, res) => {
  try {
    const phone = req.query.phone as string;
    const status = req.query.status as 'pending' | 'past' | 'cancelled' | undefined;

    if (!phone || typeof phone !== 'string') {
      return res.json({ appointments: [], counts: { pending: 0, past: 0, cancelled: 0 } });
    }

    // Get all appointments for customer
    const allAppointments = getCustomerAppointments(phone);

    // Calculate counts
    const counts = {
      pending: allAppointments.filter(a => a.status === 'pending').length,
      past: allAppointments.filter(a => a.status === 'past').length,
      cancelled: allAppointments.filter(a => a.status === 'cancelled').length,
    };

    // Filter by status if provided
    let filteredAppointments = allAppointments;
    if (status) {
      filteredAppointments = allAppointments.filter(a => a.status === status);
    }

    // Convert Date objects to ISO strings for JSON serialization
    const serializedAppointments = filteredAppointments.map(apt => ({
      ...apt,
      date: apt.date.toISOString(),
    }));

    res.json({ appointments: serializedAppointments, counts });
  } catch (error) {
    console.error('[Appointments] Error:', error);
    res.status(500).json({ error: 'Failed to fetch appointments', appointments: [], counts: { pending: 0, past: 0, cancelled: 0 } });
  }
});

app.post('/api/transcript/append', async (req, res) => {
  try {
    const { role, content } = req.body as { role: string; content: string };
    if (!role || !content || typeof content !== 'string') {
      return res.status(400).json({ ok: false });
    }
    transcriptTurns.push({ role, content });
    transcriptTurnCount++;

    // If transcript is arriving but no call session was explicitly started,
    // auto-start a minimal in-memory call session so that nudges and lead
    // scoring can still function. This is a fallback for cases where the
    // frontend failed to call /api/call/start.
    if (!currentCallId && !callStartTime && transcriptTurns.length === 1) {
      const callId = `call-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      currentCallId = callId;
      callStartTime = new Date();
      currentCustomerPhone = 'unknown';
      currentCustomerData = {
        firstName: '',
        lastName: '',
        zipcode: '',
        phone: 'unknown',
      };

      // Initialize a conservative default lead score so lead score history
      // and dashboard still have meaningful values.
      const initialScore = Math.min(5.0, LEAD_SCORE_MAX);
      leadScoreHistory = [{
        score: initialScore,
        timestamp: callStartTime.toISOString(),
        reason: 'Auto-started score from transcript (no explicit /api/call/start)',
      }];
      currentLeadScore = {
        score: initialScore,
        baseScore: initialScore,
        adjustments: [],
        lastUpdated: callStartTime.toISOString(),
      };

      console.log(`[Call] Auto-started session from transcript append: ${callId}`);
    }

    // Update lead score every 2-3 turns if we have a current score
    if (currentLeadScore && transcriptTurnCount % 2 === 0) {
      const recentTurns = transcriptTurns.slice(-3); // Last 2-3 turns
      if (recentTurns.length >= 2) {
        try {
          const analysis = await analyzeConversationForScore(recentTurns, currentLeadScore.score);
          if (Math.abs(analysis.delta) > 0.05) { // Only update if meaningful change
            // Apply hard limit of 9.4 - score never exceeds this value
            const newScore = Math.max(LEAD_SCORE_MIN, Math.min(LEAD_SCORE_MAX, currentLeadScore.score + analysis.delta));
            currentLeadScore.adjustments.push({
              delta: analysis.delta,
              reason: analysis.reason,
              timestamp: new Date().toISOString(),
            });
            currentLeadScore.score = Math.round(newScore * 10) / 10;
            currentLeadScore.lastUpdated = new Date().toISOString();

            // Track in lead score history
            leadScoreHistory.push({
              score: currentLeadScore.score,
              timestamp: new Date().toISOString(),
              reason: analysis.reason
            });

            console.log(`[Lead Score] Updated: ${currentLeadScore.score}/10 (delta: ${analysis.delta > 0 ? '+' : ''}${analysis.delta.toFixed(2)}, reason: ${analysis.reason})`);
          }
        } catch (error) {
          console.error('[Lead Score] Update error:', error);
        }
      }
    }

    // Smart Debounce: Wait for 1 second of silence before generating
    // This prevents nudges from appearing mid-sentence and reduces spam.
    if (currentCallId && transcriptTurns.length >= 2) {
      if (nudgeGenerationTimeout) {
        clearTimeout(nudgeGenerationTimeout);
      }

      nudgeGenerationTimeout = setTimeout(() => {
        console.log(`[Nudges] Triggering generation after 1s silence (turns: ${transcriptTurns.length})`);
        generateNudgesFromTranscript();
      }, 1000);
    } else if (!currentCallId) {
      console.log(`[Nudges] No active call session - cannot generate nudges`);
    }

    return res.json({ ok: true });
  } catch (e) {
    console.error('[Transcript] Append error:', e);
    res.json({ ok: true });
  }
});

// Function to generate nudges (extracted for reuse)
async function generateNudgesFromTranscript() {
  try {
    // Only generate if we have at least 2 turns and a call is active
    if (!currentCallId) {
      console.log(`[Nudges] Skipping generation - no active call (currentCallId: ${currentCallId})`);
      return;
    }
    if (transcriptTurns.length < 2) {
      console.log(`[Nudges] Skipping generation - not enough turns (${transcriptTurns.length} < 2)`);
      return;
    }

    // Require at least one CSR/user turn before generating any nudges
    const hasUserTurn = transcriptTurns.some(t => t.role === 'user');
    if (!hasUserTurn) {
      console.log('[Nudges] Skipping generation - no user/CSR turns yet');
      return;
    }
    const now = Date.now();
    // Throttle: don't generate if we just generated nudges within the last 2.5 seconds
    if (now - lastNudgeGenerationTime < 2500) {
      return;
    }

    // Only generate if there have been enough new turns since the last nudge batch
    let newTurnsSinceLast = transcriptTurns.length - lastNudgeTranscriptTurnCount;
    if (newTurnsSinceLast < 0) {
      // Defensive reset in case counters get out of sync across calls
      lastNudgeTranscriptTurnCount = 0;
      newTurnsSinceLast = transcriptTurns.length;
    }
    if (newTurnsSinceLast < 2) {
      console.log(`[Nudges] Skipping generation - only ${newTurnsSinceLast} new turns since last nudges`);
      return;
    }

    lastNudgeGenerationTime = now;
    lastNudgeTranscriptTurnCount = transcriptTurns.length;

    // Build service catalog context for nudge generation
    function buildServiceCatalogContext(): string {
      return `

BUSINESS: Dryer Vent Wizard of Central Dallas/Ft. Worth
SPECIALIZATION: Dryer vent cleaning, installation, inspection, and repair services.

CORE SERVICES:
1. **Dryer Vent Cleaning** - Removes lint buildup, improves efficiency, reduces fire risk. Eco-friendly mechanical cleaning (no harsh chemicals).
2. **Dryer Vent Inspection** - Free visual inspection to identify issues. Often included with other services.
3. **New Dryer Vent Installation** - Proper installation for new homes or dryer relocations. Ensures optimal airflow and safety.
4. **Dryer Vent Repair** - Fixes damaged, improperly installed, or clogged vents. Includes reconfiguration for better airflow.

ADDITIONAL SERVICES (Upsell/Cross-sell):
5. **Booster Fan Installation** - For long vent runs or multiple bends. Significantly improves airflow and drying efficiency.
6. **In-line Lint Capture Box** - Reduces lint accumulation in vent line. Easy to clean, extends time between full cleanings.
7. **HVAC Duct Cleaning** (Cross-sell) - Removes dust, allergens, pet dander from air ducts. Improves indoor air quality. Great for customers with pets or allergies.

CROSS-SELL STRATEGY CATALOG:

**When to Upsell Dryer Vent Cleaning:**
- Customer mentions: "takes forever to dry", "extra cycles", "clothes still damp", "inefficient"
- Strategy: Highlight time savings, energy cost reduction, fire safety
- Typical discount: 10-15%

**When to Upsell Booster Fan:**
- Customer mentions: "long vent run", "basement to roof", "multiple bends", "still slow after cleaning"
- Strategy: Explain how it solves airflow problems that cleaning alone can't fix
- Often bundled with cleaning or repair

**When to Upsell Lint Capture Box:**
- Customer mentions: "frequent cleaning needed", "lots of lint", "want to reduce maintenance"
- Strategy: Position as preventive maintenance that extends cleaning intervals

**When to Cross-sell HVAC Duct Cleaning:**
- Customer mentions: "pets", "allergies", "dust", "air quality", "asthma"
- Strategy: Connect dryer vent health to overall home air quality
- Different service, different day - don't oversell in same call

**When to Upsell Vent Repair/Reconfiguration:**
- Customer mentions: "rattling noise", "vibration", "improper installation", "DIY didn't work"
- Strategy: Explain that cleaning won't fix structural issues
- May require partial disassembly and new components

**When to Upsell Inspection (if not already included):**
- Customer is unsure of problem, first-time caller, or "just checking"
- Strategy: Offer free inspection with service, or standalone for $X
- Gateway to identifying real issues and recommending solutions

PRICING GUIDELINES:
- Standard discounts: 10-15% for bundled services
- Never exceed 15% discount without manager approval
- Inspection usually free when bundled with cleaning or repair
`;
    }


    // auto-generate nudges using a recent window of the conversation
    // Reduced context window to 12 turns for faster processing and focus on immediate context
    const lines = transcriptTurns.slice(-12);
    console.log(`[Nudges] Generating nudges from ${transcriptTurns.length} total turns (context: last 12)`);

    // Get recent nudge details to avoid repeating the same strategy
    const recentNudges = recentNudgesDetails.slice(-20);
    const recentTitles = Array.from(recentlyShownNudges.keys()).slice(-20);
    const pendingTitles = pendingNudges.map(n => n.title);
    const allRecentTitles = [...new Set([...recentTitles, ...pendingTitles])];

    // Build comprehensive customer context
    // NOTE: We are NOT using historical data for proactive selling as requested, 
    // but we still pass the context object in case it's needed for other logic.
    // The prompt will be instructed to rely on VERBAL CUES.
    // Build comprehensive customer context
    // REPLACED generic mock data with specific USER-PROVIDED PERSONA based on transcripts.
    const customerContext = `
CUSTOMER PERSONA (Derived from previous calls):
- Name: Erin Pacini (Catonsville, 11 Dungaree Road)
- Status: Existing Maintenance Plan Member
- Current Issues: 
  - Dryer taking forever to dry (requires extra cycles).
  - Indicator light keeps going off.
  - "Rattling/scraping" noise from vents.
- System Diagnosis (from Technician Shannon):
  - Vent line heavily clogged/jammed with lint.
  - Improper installation: Wrong components, too many bends, incorrect duct type.
  - Metal duct sections rubbing together (source of noise).
  - Needs partial disassembly and reconfiguration of vent run.
- Customer Preferences:
  - Values ECO-FRIENDLY methods (no harsh chemicals).
  - Interested in "In-line lint capture boxes" or booster fans.
  - Previously tried a DIY vent cleaning kit (ineffective).
- Opportunity Areas:
  - High need for "Vent Reconfiguration" or "Booster Fan" (due to long run/bends).
  - Reassurance about "Mechanical Cleaning" (eco-friendly).
`;

    // Build lead score context for nudge generation
    const leadScoreContext = currentLeadScore
      ? `\n\nLEAD SCORE: ${currentLeadScore.score}/10`
      : '';

    const system = `You are an expert sales coach. Your goal is to spot HIGH-VALUE opportunities in a live call and suggest "nudges" to the CSR.

CRITICAL INSTRUCTION: You must be SELECTIVE. Do NOT generate a nudge unless there is a CLEAR, HIGH-VALUE opportunity. If the conversation is routine, return an empty list [].

OUTPUT FORMAT: JSON with up to 2 nudges.
{
  "nudges": [
    {
      "id": "string",
      "type": "upsell" | "cross_sell" | "tip",
      "title": "string (max 40 chars)",
      "body": "string (max 140 chars)",
      "priority": 1,
      "strategy_id": "string (REQUIRED)"
    }
  ]
}

STRATEGY_ID: You MUST assign a unique ID to the underlying *concept* of the nudge (e.g., "upsell_dryer_cleaning", "handle_price_objection", "ask_year_built"). This is used to prevent repeating the same advice with different wording.

OPPORTUNITY DEFINITIONS (When to Nudge):

1. MANDATORY: PRICE/DISCOUNT REQUESTS (Always Nudge):
   - Trigger: Customer mentions "price", "cost", "expensive", "discount", "deal", "cheaper".
   - Action: Suggest a specific discount or value proposition.
   - Strategy ID: "handle_price_objection" or "offer_discount".

2. PROACTIVE UPSELL/CROSS-SELL (Create Interest):
   - Trigger: The customer gives a VERBAL CUE indicating a hidden need.
   - Examples:
     - "Takes forever to dry" / "extra cycles" → Suggest Dryer Vent Cleaning (strategy_id: "upsell_cleaning_efficiency")
     - "Rattling noise" / "vibration" → Suggest Vent Repair/Reconfiguration (strategy_id: "upsell_repair_noise")
     - "Long vent run" / "multiple bends" → Suggest Booster Fan (strategy_id: "upsell_booster_fan")
     - "Pets" / "allergies" / "air quality" → Suggest HVAC Duct Cleaning (strategy_id: "cross_sell_hvac_ducts")
     - "Lint buildup" / "frequent cleaning" → Suggest Lint Capture Box (strategy_id: "upsell_lint_box")
   - DO NOT invent services not in the catalog above
   - DO NOT suggest residential services we don't offer (e.g., home inspections, general HVAC repair)

3. CLOSE THE DEAL:
   - Trigger: Customer shows strong interest or asks "how do we proceed?"
   - Action: Guide toward booking/scheduling.
   - strategy_id: "close_booking"

STRICT RULES:
- If no clear opportunity: Return { "nudges": [] }
- NO generic advice ("Be polite", "Ask needs").
- NO repetition: If you see a "strategy_id" in the "AVOID" list, do NOT suggest it again.
- Be concise.
${leadScoreContext}${buildServiceCatalogContext()}`;

    const avoidList = recentNudges.length > 0
      ? `\n\nAVOID REPEATING THESE STRATEGIES (already shown):\n${recentNudges
        .map(n => `- Strategy: ${n.strategy_id || computeNudgeStrategyKey(n)} (Title: ${n.title})`)
        .join('\n')}`
      : '';

    const prompt = `Conversation (recent):\n${lines.map(l => `${l.role}: ${l.content}`).join('\n')}${avoidList}\n\nAnalyze the conversation context AND all available customer data above. Generate 0-2 HIGH-QUALITY, PERSONALIZED nudges that are:
- Contextually relevant to the current conversation
- Personalized based on customer history and behavior
- Avoiding services already scheduled
- Leveraging past service patterns
- Appropriate for this customer's profile

Use ALL available data (lead score, customer history, appointments, behavioral insights) to make informed, personalized suggestions. Respond ONLY as JSON { "nudges": [...] }.`;
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini', // Better quality than gpt-3.5-turbo, still fast and cost-effective
      temperature: 0.3, // Slightly higher for more creative, varied suggestions
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      max_tokens: 400, // More room for detailed, quality responses
    });
    const text = completion.choices[0]?.message?.content?.trim() || '';

    // Robust JSON parsing: strip markdown fences and extract first JSON object/array
    function parseJsonSafely(s: string) {
      if (!s) return null;
      // Remove markdown fences and common wrappers
      let cleaned = s.replace(/```(?:json)?\r?\n?/gi, '').replace(/```/g, '').trim();

      // Try direct parse first
      try { return JSON.parse(cleaned); } catch (e) { void e; }

      // Try to locate first {...} or [...] block
      const match = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
      if (match) {
        const candidate = match[0];
        try { return JSON.parse(candidate); } catch (err) {
          console.error('[Nudges] JSON candidate parse failed:', err);
          console.error('[Nudges] Candidate preview:', candidate.substring(0, 800));
          return null;
        }
      }

      // Last-resort: strip surrounding quotes/backticks and try again
      cleaned = cleaned.replace(/^['"`\s]+|['"`\s]+$/g, '');
      try { return JSON.parse(cleaned); } catch (err) {
        console.error('[Nudges] Final parse attempt failed:', err);
        console.error('[Nudges] Raw response preview:', s.substring(0, 1200));
        return null;
      }
    }

    try {
      const parsed = parseJsonSafely(text) as any;
      if (parsed && Array.isArray(parsed?.nudges)) {
        // Consider up to 3 model suggestions so we can pick a new
        // strategy from the same response if the first one is a
        // duplicate of a previous nudge.
        const incoming: Nudge[] = parsed.nudges.slice(0, 3);
        const now = Date.now();

        // Clean up old entries from recentlyShown (older than 60 seconds)
        for (const [title, timestamp] of recentlyShownNudges.entries()) {
          if (now - timestamp > 60000) {
            recentlyShownNudges.delete(title);
          }
        }

        // De-dup by title and by underlying strategy, but allow re-showing
        // after 60 seconds for DIFFERENT strategies.
        const seenTitles = new Set(pendingNudges.map(n => n.title));
        const seenStrategies = new Set<string>(
          pendingNudges.map(n => computeNudgeStrategyKey(n))
        );

        const wrapped: ServerNudge[] = incoming
          .filter(n => {
            if (!n || !n.title) return false;

            const strategyKey = computeNudgeStrategyKey(n);

            // Skip if already in pending queue by title
            if (seenTitles.has(n.title)) return false;

            // Skip if we already used this strategy earlier in the call
            if (seenStrategies.has(strategyKey)) return false;
            if (recentNudgeStrategyKeys.has(strategyKey)) return false;

            // Skip if recently shown (within last 60 seconds) by title
            const lastShown = recentlyShownNudges.get(n.title);
            if (lastShown && (now - lastShown < 60000)) return false;

            seenTitles.add(n.title);
            seenStrategies.add(strategyKey);
            return true;
          })
          .map(n => ({ ...n, sid: `${Date.now()}-${++nudgeCounter}`, createdAt: now }));

        // Record strategy keys for all wrapped nudges so we don't reuse
        // the same underlying idea later in the call.
        wrapped.forEach(n => {
          const key = computeNudgeStrategyKey(n);
          recentNudgeStrategyKeys.set(key, now);
        });

        pendingNudges.push(...wrapped);

        if (wrapped.length > 0) {
          console.log(`[Nudges] Added ${wrapped.length} new nudges to pending queue | Total pending: ${pendingNudges.length}`);
          console.log(`[Nudges] New titles: ${wrapped.map(n => n.title).join(', ')}`);
        } else if (incoming.length > 0) {
          console.log(`[Nudges] Generated ${incoming.length} nudges but all were filtered (duplicates or recently shown)`);
        }
      } else {
        console.error('[Nudges] Parse error: unable to extract nudges JSON from model response');
        console.error('[Nudges] Model response preview:', text.substring(0, 1200));
      }
    } catch (parseErr) {
      console.error('[Nudges] Unexpected parse error:', parseErr);
    }
  } catch (error) {
    console.error('[Nudges] Generation error:', error);
  }
}

// Nudge generation timeout for debounce
let nudgeGenerationTimeout: NodeJS.Timeout | null = null;

// Stop nudge generation interval (Cleanup)
function stopNudgeGenerationInterval() {
  if (nudgeGenerationTimeout) {
    clearTimeout(nudgeGenerationTimeout);
    nudgeGenerationTimeout = null;
  }
}

// Return current transcript turns
app.get('/api/transcript/latest', (_req, res) => {
  res.json({ transcript: transcriptTurns });
});

// Track lead score history for current call
let leadScoreHistory: Array<{ score: number; timestamp: string; reason?: string }> = [];

// Nudge generation interval state
// let nudgeGenerationInterval: NodeJS.Timeout | null = null; // REMOVED
let lastNudgeGenerationTime = 0;
let lastNudgeTranscriptTurnCount = 0;

// Initialize call session (called when call starts)
app.post('/api/call/start', async (req, res) => {
  try {
    const { customerPhone, customerData } = req.body;
    // Allow calls without customerPhone (use 'unknown' as fallback)
    const phone = customerPhone || 'unknown';

    // Generate unique call ID
    const callId = `call-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    currentCallId = callId;
    callStartTime = new Date();

    // Reset lead score history for new call
    leadScoreHistory = [];

    // Calculate initial lead score (only if phone is not 'unknown')
    // Default score is 5.0, but ensure it respects the max limit
    let initialScore = Math.min(5.0, LEAD_SCORE_MAX); // Default score
    if (phone !== 'unknown') {
      const history = getCustomerHistory(phone);
      const scoreResult = calculateInitialLeadScore(history);
      initialScore = scoreResult.score; // Already capped at LEAD_SCORE_MAX
    }

    // Store initial score in history
    leadScoreHistory.push({
      score: initialScore,
      timestamp: callStartTime.toISOString(),
      reason: 'Initial score based on customer history'
    });

    // Initialize current lead score
    currentLeadScore = {
      score: initialScore,
      baseScore: initialScore,
      adjustments: [],
      lastUpdated: new Date().toISOString()
    };
    currentCustomerPhone = phone;

    // Store customer data if provided
    if (customerData) {
      currentCustomerData = customerData;
    } else {
      // Fallback to minimal data
      currentCustomerData = {
        firstName: '',
        lastName: '',
        zipcode: '',
        phone: phone
      };
    }

    // Clear transcript and nudges for new call
    transcriptTurns.length = 0;
    pendingNudges.length = 0;
    transcriptTurnCount = 0;
    lastNudgeTranscriptTurnCount = 0;
    recentlyShownNudges.clear();
    recentNudgesDetails.length = 0;
    recentNudgeStrategyKeys.clear();

    // Stop any existing interval
    stopNudgeGenerationInterval();
    lastNudgeGenerationTime = 0;

    console.log(`[Call] Started: ${callId} for customer ${phone}`);
    console.log(`[Call] Nudge generation will start after 2 transcript turns`);

    res.json({ callId, startTime: callStartTime.toISOString() });
  } catch (error) {
    console.error('[Call] Start error:', error);
    res.status(500).json({ error: 'Failed to start call session' });
  }
});

// End call and save session
app.post('/api/call/end', async (req, res) => {
  try {
    // Allow ending a call even if not strictly "active" (manual completion)
    console.log(`[Debug] End call request. currentCallId: ${currentCallId}`);
    const { completedSuccessfully } = req.body || {};

    if (!currentCallId) {
      currentCallId = `manual-${Date.now()}`;
      callStartTime = new Date();
      console.log(`[Call] Manual completion initiated: ${currentCallId}`);
    }
    console.log(`[Debug] After check. currentCallId: ${currentCallId}`);

    const endTime = new Date();
    const duration = callStartTime ? Math.floor((endTime.getTime() - callStartTime.getTime()) / 1000) : 0;

    // Get transcript with sentiment
    const transcriptWithSentiment = await Promise.all(transcriptTurns.map(async (turn) => {
      const { sentiment, score } = await analyzeSentiment(turn.content);
      return {
        ...turn,
        timestamp: new Date().toISOString(), // Approximate timestamp
        sentiment,
        sentimentScore: score
      };
    }));

    // Calculate overall sentiment
    let positiveCount = 0;
    let neutralCount = 0;
    let negativeCount = 0;
    let totalScore = 0;

    transcriptWithSentiment.forEach(t => {
      if (t.sentiment === 'positive') positiveCount++;
      else if (t.sentiment === 'neutral') neutralCount++;
      else if (t.sentiment === 'negative') negativeCount++;
      totalScore += (t.sentimentScore || 0);
    });

    const avgScore = transcriptWithSentiment.length > 0 ? totalScore / transcriptWithSentiment.length : 0;

    // Analyze conversation for services and summary
    const fullTranscript = transcriptTurns.map(t => `${t.role}: ${t.content}`).join('\n');
    let conversationSummary = '';

    try {
      // Generate AI summary
      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "system",
            content: "You are a helpful assistant summarizing a customer service call. Provide a concise 2-3 sentence summary including the customer's main issue, services discussed, and the outcome."
          },
          {
            role: "user",
            content: `Summarize this call transcript:\n\n${fullTranscript}`
          }
        ],
      });
      conversationSummary = completion.choices[0].message.content || '';
    } catch (error) {
      console.error('[AI] Summary generation failed:', error);
      // Fallback summary
      conversationSummary = transcriptTurns.slice(0, 3).map(t => t.content).join(' ').substring(0, 200) + '...';
    }

    // Get nudges shown
    const nudgesShown = pendingNudges.map(n => ({
      ...n,
      timestamp: new Date(n.createdAt).toISOString()
    }));

    // Get final lead score
    const finalScore = currentLeadScore?.score || 0;
    const initialScore = leadScoreHistory[0]?.score || finalScore;

    // Get customer data
    const customerData = currentCustomerData || {
      firstName: '',
      lastName: '',
      zipcode: '',
      phone: currentCustomerPhone || 'unknown'
    };

    // Create call session
    const session: CallSession = {
      callId: currentCallId,
      customerPhone: currentCustomerPhone || 'unknown',
      startTime: callStartTime || new Date(),
      endTime,
      duration,
      transcript: transcriptWithSentiment,
      nudgesShown,
      leadScoreHistory,
      finalLeadScore: finalScore,
      initialLeadScore: initialScore,
      customerData,
      overallSentiment: {
        positive: positiveCount,
        neutral: neutralCount,
        negative: negativeCount,
        averageScore: avgScore
      },
      conversationSummary,
      completedSuccessfully
    };

    // Save session
    console.log(`[Debug] Saving session. callId: ${session.callId}, currentCallId: ${currentCallId}`);
    callSessions.set(currentCallId, session);

    // Save to SQLite database for persistence
    saveCallSession(session);

    console.log(`[Call] Ended: ${currentCallId} | Duration: ${duration}s | Score: ${initialScore} → ${finalScore}`);

    // Reset call state
    const savedCallId = currentCallId;
    currentCallId = null;
    callStartTime = null;
    leadScoreHistory = [];
    currentCustomerData = null;

    // Stop nudge generation interval
    stopNudgeGenerationInterval();
    lastNudgeGenerationTime = 0;
    lastNudgeTranscriptTurnCount = 0;
    recentNudgeStrategyKeys.clear();

    res.json({ callId: savedCallId, session });
  } catch (error) {
    console.error('[Call] End error:', error);
    res.status(500).json({ error: 'Failed to end call session' });
  }
});

// Get call session by ID
app.get('/api/call/session/:callId', (req, res) => {
  try {
    const { callId } = req.params;
    let session = callSessions.get(callId) || null;

    // Fallback to database if not in memory
    if (!session) {
      session = getCallSessionById(callId);
    }

    if (!session) {
      return res.status(404).json({ error: 'Call session not found' });
    }

    // Serialize Date objects to ISO strings
    const serialized = {
      ...session,
      startTime: session.startTime instanceof Date ? session.startTime.toISOString() : session.startTime,
      endTime: session.endTime instanceof Date ? session.endTime.toISOString() : session.endTime,
    };

    res.json(serialized);
  } catch (error) {
    console.error('[Call] Get session error:', error);
    res.status(500).json({ error: 'Failed to retrieve call session' });
  }
});

// Get latest call session
app.get('/api/call/latest', (_req, res) => {
  try {
    if (callSessions.size === 0) {
      return res.status(404).json({ error: 'No call sessions found' });
    }

    // Get the most recent session (sort by endTime, most recent first)
    const sessions = Array.from(callSessions.values());
    const latest = sessions.sort((a, b) => {
      const timeA = a.endTime instanceof Date ? a.endTime.getTime() : new Date(a.endTime).getTime();
      const timeB = b.endTime instanceof Date ? b.endTime.getTime() : new Date(b.endTime).getTime();
      return timeB - timeA;
    })[0];

    // Serialize Date objects to ISO strings
    const serialized = {
      ...latest,
      startTime: latest.startTime instanceof Date ? latest.startTime.toISOString() : latest.startTime,
      endTime: latest.endTime instanceof Date ? latest.endTime.toISOString() : latest.endTime,
    };

    res.json(serialized);
  } catch (error) {
    console.error('[Call] Get latest error:', error);
    res.status(500).json({ error: 'Failed to retrieve latest call session' });
  }
});

// Get all call sessions from database
app.get('/api/call/all', (_req, res) => {
  try {
    const sessions = getAllCallSessions();

    // Serialize Date objects to ISO strings
    const serialized = sessions.map(session => ({
      ...session,
      startTime: session.startTime instanceof Date ? session.startTime.toISOString() : session.startTime,
      endTime: session.endTime instanceof Date ? session.endTime.toISOString() : session.endTime,
    }));

    res.json(serialized);
  } catch (error) {
    console.error('[Call] Get all sessions error:', error);
    res.status(500).json({ error: 'Failed to retrieve call sessions' });
  }
});

// Get call history for CallsHistory page (transformed format)
app.get('/api/call/history', (_req, res) => {
  try {
    const sessions = getAllCallSessions();

    // Transform CallSession to CallHistoryItem format
    const historyItems = sessions.map(session => {
      // Customer name
      const customerName = `${session.customerData?.firstName || ''} ${session.customerData?.lastName || ''}`.trim() || 'Unknown Customer';

      // Determine conversion status from transcript or lead score
      let conversionStatus: 'booked' | 'converted' | 'lost' | 'in_progress' = 'in_progress';
      const transcriptText = session.transcript?.map(t => t.content).join(' ').toLowerCase() || '';

      if (session.completedSuccessfully === true) {
        // Explicitly completed via button
        conversionStatus = session.finalLeadScore >= 7 ? 'converted' : 'booked';
      } else if (session.completedSuccessfully === false) {
        // Explicitly ended without completion
        conversionStatus = 'lost';
      } else {
        // Fallback to auto-detection
        if (transcriptText.includes('booked') || transcriptText.includes('appointment scheduled') || transcriptText.includes('see you on')) {
          conversionStatus = 'booked';
        } else if (session.finalLeadScore >= 7) {
          conversionStatus = 'converted';
        } else if (transcriptText.includes('not interested') || transcriptText.includes('too expensive') || session.finalLeadScore < 4) {
          conversionStatus = 'lost';
        }
      }

      // Calculate lead score change
      const leadScoreChange = (session.finalLeadScore || 0) - (session.initialLeadScore || 0);

      // Determine overall sentiment
      const sentiment = session.overallSentiment || { positive: 0, neutral: 0, negative: 0, averageScore: 0.5 };
      let overall: 'positive' | 'neutral' | 'negative' = 'neutral';
      if (sentiment.positive > sentiment.neutral && sentiment.positive > sentiment.negative) {
        overall = 'positive';
      } else if (sentiment.negative > sentiment.positive && sentiment.negative > sentiment.neutral) {
        overall = 'negative';
      }

      // Extract services discussed from transcript
      const servicesDiscussed: string[] = [];
      const serviceKeywords = {
        'Dryer Vent Cleaning': ['dryer vent cleaning', 'cleaning', 'clean the vent'],
        'Dryer Vent Inspection': ['inspection', 'inspect', 'check the vent'],
        'Dryer Vent Repair': ['repair', 'fix', 'broken'],
        'Booster Fan': ['booster fan', 'fan installation'],
        'HVAC Maintenance': ['hvac', 'air duct'],
      };

      for (const [service, keywords] of Object.entries(serviceKeywords)) {
        if (keywords.some(keyword => transcriptText.includes(keyword))) {
          servicesDiscussed.push(service);
        }
      }

      // If no services found, add a default
      // If no services found, add a default
      if (servicesDiscussed.length === 0) {
        servicesDiscussed.push('Dryer Vent Cleaning');
      }

      // Create summary from transcript
      const summary = session.conversationSummary || (session.transcript && session.transcript.length > 0
        ? session.transcript.slice(0, 3).map(t => t.content).join(' ').substring(0, 200) + '...'
        : 'Call completed successfully.');

      return {
        callId: session.callId,
        customerName,
        customerPhone: session.customerPhone || session.customerData?.phone || 'Unknown',
        csrName: 'AI Agent',
        date: session.endTime instanceof Date ? session.endTime.toISOString() : session.endTime,
        duration: session.duration || 0,
        conversionStatus,
        finalLeadScore: session.finalLeadScore || 0,
        leadScoreChange,
        sentiment: {
          positive: sentiment.positive,
          neutral: sentiment.neutral,
          negative: sentiment.negative,
          overall,
          averageScore: sentiment.averageScore
        },
        servicesDiscussed,
        summary,
        isActive: false,
        isRealData: false  // Frontend will set this to true
      };
    });

    res.json({ calls: historyItems });
  } catch (error) {
    console.error('[Call] Get history error:', error);
    res.status(500).json({ error: 'Failed to retrieve call history' });
  }
});

// Return current pending nudges without draining; client will ACK what it shows
app.get('/api/nudges/latest', (_req, res) => {
  const toSend = pendingNudges.slice(0, 16);
  if (toSend.length > 0) {
    console.log(`[Nudges] Serving ${toSend.length} pending nudges to client`);
  }
  res.json({ nudges: toSend });
});

// Acknowledge and remove shown nudges by sid array
app.post('/api/nudges/ack', async (req, res) => {
  try {
    const { sids } = req.body as { sids: string[] };
    if (!Array.isArray(sids) || !sids.length) return res.json({ ok: true });
    const set = new Set(sids);
    const beforeCount = pendingNudges.length;
    const now = Date.now();

    // Mark nudges as recently shown before removing them
    const ackedNudges = pendingNudges.filter(n => set.has(n.sid));
    ackedNudges.forEach(n => {
      recentlyShownNudges.set(n.title, now);
    });

    // Store full details of recently shown nudges for semantic de-duplication in LLM prompt
    if (ackedNudges.length > 0) {
      ackedNudges.forEach(n => {
        recentNudgesDetails.push({
          id: n.id,
          type: n.type,
          title: n.title,
          body: n.body,
          priority: n.priority,
          strategy_id: n.strategy_id, // Store strategy_id for future avoidance
        });
      });
      // Keep only the last 50 nudges to bound memory
      if (recentNudgesDetails.length > 50) {
        recentNudgesDetails.splice(0, recentNudgesDetails.length - 50);
      }
    }

    pendingNudges = pendingNudges.filter(n => !set.has(n.sid));
    const removedCount = beforeCount - pendingNudges.length;
    if (removedCount > 0) {
      console.log(`[Nudges] ACKed ${removedCount} nudges (marked as recently shown) | Remaining: ${pendingNudges.length}`);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[Nudges] ACK error:', err);
    res.json({ ok: true });
  }
});

// Frontend polling endpoint
app.get('/api/latest-response', (req, res) => {
  if (latestResponse) {
    const responseToSend = latestResponse;
    latestResponse = null;
    res.json({ reply: responseToSend });
  } else {
    res.json({ reply: null });
  }
});

// Start server
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
  console.log(`Admin interface: http://localhost:${port}/admin`);
});
