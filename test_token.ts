


const BASE_URL = 'http://localhost:3001';

async function testToken() {
    console.log('Testing /api/realtime/token...');
    try {
        const res = await fetch(`${BASE_URL}/api/realtime/token`, { method: 'POST' });
        if (!res.ok) {
            console.error('Failed:', await res.text());
            return;
        }
        const data = await res.json();
        console.log('Success! Token received:', data.token ? 'YES' : 'NO');
    } catch (err) {
        console.error('Error:', err);
    }
}

testToken();
