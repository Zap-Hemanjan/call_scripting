import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

type CallSession = {
    callId: string;
    customerPhone: string;
    startTime: string;
    endTime: string;
    duration: number;
    finalLeadScore: number;
    initialLeadScore: number;
    customerData: { firstName: string; lastName: string; zipcode: string; phone: string };
};

const COLORS = {
    high: '#10b981',
    medium: '#f59e0b',
    low: '#ef4444',
};

export default function Studio() {
    const navigate = useNavigate();
    const [sessions, setSessions] = useState<CallSession[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchSessions = async () => {
            try {
                const response = await fetch('http://localhost:3001/api/call/all');
                if (response.ok) {
                    const data = await response.json();
                    setSessions(data);
                }
            } catch (error) {
                console.error('Error fetching call sessions:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchSessions();
    }, []);

    const formatDuration = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}m ${secs}s`;
    };

    const formatDate = (dateStr: string) => {
        const date = new Date(dateStr);
        return date.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    };

    // Segment calls by lead score
    const highPriority = sessions.filter(s => s.finalLeadScore > 7);
    const mediumPriority = sessions.filter(s => s.finalLeadScore >= 4 && s.finalLeadScore <= 7);
    const lowPriority = sessions.filter(s => s.finalLeadScore < 4);

    const renderCallCard = (session: CallSession) => {
        const scoreColor = session.finalLeadScore > 7 ? COLORS.high : session.finalLeadScore >= 4 ? COLORS.medium : COLORS.low;
        const customerName = `${session.customerData.firstName} ${session.customerData.lastName}`.trim() || 'Unknown';

        return (
            <Card
                key={session.callId}
                className="cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => navigate(`/dashboard/${session.callId}`)}
            >
                <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-3">
                        <div className="flex-1">
                            <h3 className="font-semibold text-lg">{customerName}</h3>
                            <p className="text-sm text-muted-foreground">{session.customerData.phone}</p>
                        </div>
                        <Badge
                            className="text-lg font-bold px-3 py-1"
                            style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                            {session.finalLeadScore.toFixed(1)}
                        </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                        <div>
                            <p className="text-muted-foreground">Date & Time</p>
                            <p className="font-medium">{formatDate(session.endTime)}</p>
                        </div>
                        <div>
                            <p className="text-muted-foreground">Duration</p>
                            <p className="font-medium">{formatDuration(session.duration)}</p>
                        </div>
                    </div>
                </CardContent>
            </Card>
        );
    };

    const renderSegment = (title: string, calls: CallSession[], color: string, emptyMessage: string) => (
        <div className="mb-8">
            <div className="flex items-center gap-3 mb-4">
                <div
                    className="w-4 h-4 rounded-full"
                    style={{ backgroundColor: color }}
                />
                <h2 className="text-2xl font-bold">{title}</h2>
                <Badge variant="secondary" className="ml-2">{calls.length}</Badge>
            </div>

            {calls.length === 0 ? (
                <Card className="p-8">
                    <p className="text-center text-muted-foreground">{emptyMessage}</p>
                </Card>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {calls.map(renderCallCard)}
                </div>
            )}
        </div>
    );

    if (loading) {
        return (
            <div className="min-h-screen bg-background">
                <Header />
                <div className="flex items-center justify-center h-[calc(100vh-3.5rem)]">
                    <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
                        <p className="text-muted-foreground">Loading call history...</p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background">
            <Header />

            <div className="max-w-7xl mx-auto p-6 space-y-8">
                {/* Page Header */}
                <div className="mb-8">
                    <h1 className="text-4xl font-bold mb-2">Studio</h1>
                    <p className="text-muted-foreground">Call history organized by lead score priority</p>
                </div>

                {/* High Priority Segment */}
                {renderSegment(
                    'High Priority',
                    highPriority,
                    COLORS.high,
                    'No calls in this category'
                )}

                {/* Medium Priority Segment */}
                {renderSegment(
                    'Medium Priority',
                    mediumPriority,
                    COLORS.medium,
                    'No calls in this category'
                )}

                {/* Low Priority Segment */}
                {renderSegment(
                    'Low Priority',
                    lowPriority,
                    COLORS.low,
                    'No calls in this category'
                )}
            </div>
        </div>
    );
}
