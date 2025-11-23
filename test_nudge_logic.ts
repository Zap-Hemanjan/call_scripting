
// import fetch from 'node-fetch'; // Built-in in Node 18+

const BASE_URL = 'http://localhost:3001';

async function runTest() {
    console.log('--- Starting Nudge System Test ---');

    // 1. Start a Call
    console.log('1. Starting Call...');
    const startRes = await fetch(`${BASE_URL}/api/call/start`, { method: 'POST' });
    const startData = await startRes.json();
    console.log('   Start Response:', JSON.stringify(startData));

    if (startData.error) {
        console.error('!!! FAILED TO START CALL !!!');
        console.error('Error:', startData.error);
        return;
    }

    const callId = startData.callId || startData.sessionId;
    console.log(`   Call started: ${callId}`);

    // Helper to append transcript
    const append = async (role: string, content: string) => {
        console.log(`   Appending ${role}: "${content}"`);
        await fetch(`${BASE_URL}/api/transcript/append`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, content })
        });
    };

    // Helper to get nudges
    const checkNudges = async () => {
        const res = await fetch(`${BASE_URL}/api/nudges/latest?callId=${callId}`);
        const data = await res.json();
        return data.nudges;
    };

    // 2. Simulate Conversation (Trigger: Eco-friendly preference)
    console.log('\n2. Simulating "Chemicals" concern (Persona Trigger)...');
    await append('user', 'Hi, this is Erin Pacini.');
    await append('assistant', 'Hi Erin, how can I help?');
    await append('user', 'I am really worried about the cleaning methods. do you use harsh chemicals?');

    console.log('   Waiting 3.0s for debounce & generation...');
    await new Promise(r => setTimeout(r, 3000));

    const nudges1 = await checkNudges();
    console.log('   Nudges Generated:', JSON.stringify(nudges1, null, 2));

    // 3. Simulate Conversation (Trigger: Efficiency/Booster Fan)
    console.log('\n3. Simulating "Drying Time" issue (Persona Trigger)...');
    await append('user', 'Also, my dryer is still taking forever to dry clothes.');
    await append('assistant', 'That sounds frustrating.');
    await append('user', 'Yeah, I think the run is just too long.');

    console.log('   Waiting 3.0s for debounce & generation...');
    await new Promise(r => setTimeout(r, 3000));

    const nudges2 = await checkNudges();
    console.log('   Nudges Generated:', JSON.stringify(nudges2, null, 2));

    // 4. End Call
    console.log('\n4. Ending Call...');
    await fetch(`${BASE_URL}/api/call/end`, { method: 'POST' });
    console.log('--- Test Complete ---');
}

runTest().catch(console.error);
