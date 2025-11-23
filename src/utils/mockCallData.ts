export type ConversionStatus = 'booked' | 'converted' | 'lost' | 'in_progress';

export type CallHistoryItem = {
    callId: string;
    customerName: string;
    customerPhone: string;
    csrName: string;
    date: string;
    duration: number; // seconds
    conversionStatus: ConversionStatus;
    finalLeadScore: number;
    leadScoreChange: number;
    sentiment: {
        positive: number;
        neutral: number;
        negative: number;
        overall: 'positive' | 'neutral' | 'negative';
        averageScore: number;
    };
    servicesDiscussed: string[];
    summary: string;
    isActive: boolean;
    isRealData: boolean;
};

// Full detailed session type matching backend CallSession
export type DetailedCallSession = {
    callId: string;
    customerPhone: string;
    startTime: string;
    endTime: string;
    duration: number;
    transcript: Array<{
        role: string;
        content: string;
        timestamp: string;
        sentiment?: 'positive' | 'neutral' | 'negative';
        sentimentScore?: number;
    }>;
    nudgesShown: Array<{
        id: string;
        type: 'upsell' | 'cross_sell' | 'tip';
        title: string;
        body: string;
        priority: 1 | 2 | 3;
        timestamp: string;
    }>;
    leadScoreHistory: Array<{ score: number; timestamp: string; reason?: string }>;
    finalLeadScore: number;
    initialLeadScore: number;
    customerData: { firstName: string; lastName: string; zipcode: string; phone: string };
    overallSentiment: { positive: number; neutral: number; negative: number; averageScore: number };
    servicesDiscussed: string[];
    transcriptSummary: string;
    conversationMetrics: {
        talkTimeRatio: {
            csrWordCount: number;
            customerWordCount: number;
            csrPercentage: number;
            customerPercentage: number;
        };
        responseQuality: {
            questionsAnswered: number;
            acknowledgmentCount: number;
            empathyScore: number;
            overallScore: number;
        };
        keyTopics: Array<{ topic: string; frequency: number; category: string }>;
        conversionIndicators: {
            appointmentStatus: 'booked' | 'discussed' | 'not_mentioned';
            pricingDiscussed: boolean;
            pricingAmounts: string[];
            objectionsRaised: Array<{ objection: string; resolved: boolean }>;
            commitmentLevel: 'high' | 'medium' | 'low';
        };
    };
};

const firstNames = [
    'Sarah', 'Michael', 'Jennifer', 'David', 'Lisa', 'Robert', 'Amanda', 'James',
    'Emily', 'Christopher', 'Jessica', 'Daniel', 'Ashley', 'Matthew', 'Michelle',
    'Andrew', 'Stephanie', 'Joseph', 'Nicole', 'Ryan'
];

const lastNames = [
    'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez',
    'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas',
    'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee'
];

const csrNames = [
    'Alex Thompson',
    'Jordan Martinez',
    'Taylor Chen',
    'Morgan Anderson',
    'Casey Williams',
    'Riley Johnson'
];

const services = [
    'Dryer Vent Cleaning',
    'Dryer Vent Inspection',
    'Dryer Vent Repair',
    'Dryer Vent Installation',
    'HVAC Maintenance',
    'Air Duct Cleaning'
];

const summaries = [
    'Customer inquired about dryer vent cleaning services. Discussed pricing and availability. Successfully booked appointment for next Tuesday.',
    'Residential customer called regarding dryer efficiency issues. Recommended inspection and cleaning. Customer expressed interest but wants to discuss with spouse first.',
    'Follow-up call for existing customer. Discussed additional HVAC maintenance services. Customer was very satisfied with previous service.',
    'New customer inquiry about dryer vent installation for new construction. Provided detailed quote and timeline. Customer comparing with other providers.',
    'Customer concerned about fire hazards from lint buildup. Emergency service requested and scheduled. High priority appointment confirmed.',
    'Routine maintenance call. Customer has been with us for 3 years. Scheduled annual dryer vent inspection and cleaning.',
    'Customer called about unusual dryer noises. Recommended immediate inspection. Appointment booked for same-day service.',
    'Commercial property manager inquiring about multi-unit dryer vent services. Discussed bulk pricing and maintenance contracts.',
    'Customer had questions about dryer vent safety standards. Provided educational information and scheduled inspection.',
    'Upset customer regarding previous service. Listened to concerns and offered complimentary follow-up inspection to ensure satisfaction.',
    'New homeowner asking about dryer vent cleaning frequency. Educated on best practices and booked first service appointment.',
    'Customer interested in comprehensive home maintenance package including dryer vent and HVAC services.',
    'Quick inquiry about service availability. Customer needed immediate assistance due to dryer malfunction.',
    'Friendly conversation with long-term customer. Discussed seasonal maintenance and booked services for fall.',
    'Customer comparing service packages. Provided detailed breakdown of all options and benefits.',
    'Landlord calling about rental property maintenance. Discussed tenant coordination and scheduled services.',
    'Customer reported improved dryer efficiency after our last service. Called to schedule next annual maintenance.',
    'New customer referral from existing client. High interest in premium service package with warranty.',
    'Customer had concerns about pricing. Explained value proposition and offered flexible payment options.',
    'Quick and efficient call. Customer knew exactly what they needed and booked appointment immediately.'
];

function randomElement<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomPhone(): string {
    const area = randomInt(200, 999);
    const prefix = randomInt(200, 999);
    const line = randomInt(1000, 9999);
    return `(${area}) ${prefix}-${line}`;
}

function randomDate(daysAgo: number): string {
    const now = new Date();
    const date = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
    // Add random hours and minutes
    date.setHours(randomInt(8, 18), randomInt(0, 59), randomInt(0, 59));
    return date.toISOString();
}

function generateConversionStatus(): ConversionStatus {
    const rand = Math.random();
    if (rand < 0.30) return 'booked';
    if (rand < 0.70) return 'converted';
    if (rand < 0.90) return 'lost';
    return 'in_progress';
}

function generateSentiment(conversionStatus: ConversionStatus): CallHistoryItem['sentiment'] {
    let positive: number, neutral: number, negative: number;

    if (conversionStatus === 'booked' || conversionStatus === 'converted') {
        // More positive sentiment for successful calls
        positive = randomInt(50, 80);
        negative = randomInt(0, 10);
        neutral = 100 - positive - negative;
    } else if (conversionStatus === 'lost') {
        // More negative sentiment for lost calls
        negative = randomInt(30, 60);
        positive = randomInt(10, 30);
        neutral = 100 - positive - negative;
    } else {
        // Balanced for in-progress
        positive = randomInt(30, 50);
        negative = randomInt(10, 30);
        neutral = 100 - positive - negative;
    }

    const overall = positive > neutral && positive > negative ? 'positive' :
        negative > positive && negative > neutral ? 'negative' : 'neutral';

    const averageScore = (positive * 1.0 + neutral * 0.5 + negative * 0.0) / 100;

    return { positive, neutral, negative, overall, averageScore };
}

function generateServices(): string[] {
    const count = randomInt(1, 3);
    const selected: string[] = [];
    const availableServices = [...services];

    for (let i = 0; i < count; i++) {
        if (availableServices.length === 0) break;
        const index = randomInt(0, availableServices.length - 1);
        selected.push(availableServices[index]);
        availableServices.splice(index, 1);
    }

    return selected;
}

function generateLeadScore(conversionStatus: ConversionStatus): { final: number; change: number } {
    let final: number;

    if (conversionStatus === 'booked') {
        final = randomInt(75, 95) / 10; // 7.5 - 9.5
    } else if (conversionStatus === 'converted') {
        final = randomInt(65, 85) / 10; // 6.5 - 8.5
    } else if (conversionStatus === 'lost') {
        final = randomInt(20, 50) / 10; // 2.0 - 5.0
    } else {
        final = randomInt(50, 70) / 10; // 5.0 - 7.0
    }

    const change = randomInt(-15, 30) / 10; // -1.5 to  3.0

    return { final, change };
}

export function generateMockCallData(): CallHistoryItem[] {
    const calls: CallHistoryItem[] = [];
    const count = randomInt(15, 20);

    for (let i = 0; i < count; i++) {
        const firstName = randomElement(firstNames);
        const lastName = randomElement(lastNames);
        const conversionStatus = generateConversionStatus();
        const sentiment = generateSentiment(conversionStatus);
        const leadScores = generateLeadScore(conversionStatus);

        calls.push({
            callId: `mock-${Date.now()}-${i}`,
            customerName: `${firstName} ${lastName}`,
            customerPhone: randomPhone(),
            csrName: randomElement(csrNames),
            date: randomDate(randomInt(0, 30)),
            duration: randomInt(180, 900), // 3-15 minutes
            conversionStatus,
            finalLeadScore: leadScores.final,
            leadScoreChange: leadScores.change,
            sentiment,
            servicesDiscussed: generateServices(),
            summary: randomElement(summaries),
            isActive: false,
            isRealData: false
        });
    }

    // Sort by date descending (most recent first)
    calls.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return calls;
}

// Export singleton instance for consistency across page loads during a session
let cachedMockData: CallHistoryItem[] | null = null;

export function getMockCallData(): CallHistoryItem[] {
    if (!cachedMockData) {
        cachedMockData = generateMockCallData();
    }
    return cachedMockData;
}

// Reset mock data (useful for testing)
export function resetMockCallData(): void {
    cachedMockData = null;
}
