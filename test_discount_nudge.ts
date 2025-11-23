


const BASE_URL = 'http://localhost:3001';

async function testDiscountNudge() {
    console.log('--- Starting Discount Nudge Test ---');

    // 1. Start a Call
    console.log('1. Starting Call Session...');
    const startRes = await fetch(`${BASE_URL}/api/call/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            customerPhone: '555-0199',
            customerData: { firstName: 'Test', lastName: 'User', zipcode: '12345', phone: '555-0199' }
        })
    });

    if (!startRes.ok) {
        console.error('Failed to start call:', await startRes.text());
        return;
    }
    const startData = await startRes.json();
    const callId = startData.callId;
    console.log('Call Started:', callId);

    // 2. Simulate Conversation (Price Objection)
    console.log('2. Sending Transcript (Price Objection)...');
    await fetch(`${BASE_URL}/api/transcript/append`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'assistant', content: 'The total for the cleaning would be $250.' })
    });

    await fetch(`${BASE_URL}/api/transcript/append`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'user', content: 'Wow, that sounds really expensive. Do you have any discounts?' })
    });

    // 3. Wait for Nudge Generation (Debounce 1s + Processing)
    console.log('3. Waiting for Nudge Generation (3s)...');
    await new Promise(resolve => setTimeout(resolve, 3000));

    // 4. Check for Nudges
    console.log('4. Checking for Nudges...');
    const nudgesRes = await fetch(`${BASE_URL}/api/nudges/latest`);
    const nudgesData = await nudgesRes.json();

    console.log('Nudges Received:', JSON.stringify(nudgesData, null, 2));

    const hasDiscountNudge = nudgesData.nudges.some((n: any) =>
        n.strategy_id?.includes('price') ||
        n.strategy_id?.includes('discount') ||
        n.title.toLowerCase().includes('discount')
    );

    if (hasDiscountNudge) {
        console.log('SUCCESS: Discount nudge generated!');
    } else {
        console.error('FAILURE: No discount nudge found.');
    }

    // 5. End Call
    await fetch(`${BASE_URL}/api/call/end`, { method: 'POST' });
    console.log('--- Test Complete ---');
}

testDiscountNudge();
