# Customer Persona Configuration

## Quick Start

To change the AI customer in the `/admin` call simulator:

1. **Edit `customer-persona.ts`**
2. **Modify the `CUSTOMER_PERSONA` object**
3. **Restart the server** (it will auto-restart if using `tsx watch`)

## Default Persona: Erin Pacini

The default customer is configured with:
- **Problem:** Dryer takes forever to dry + rattling noise
- **Personality:** Polite but frustrated, eco-conscious
- **Goal:** Schedule inspection
- **Interests:** Cleaning, booster fan solutions

## Changing the Persona

### Option 1: Edit the Default

Open `customer-persona.ts` and modify the `CUSTOMER_PERSONA` object:

```typescript
export const CUSTOMER_PERSONA = {
  name: "Your Name",
  location: "Your City (Address)",
  issue: "your specific problem",
  // ... modify other fields
};
```

### Option 2: Use an Alternative Persona

There are pre-configured alternatives in `ALTERNATIVE_PERSONAS`:
- **petOwner** - Customer with pets and air quality concerns
- **newInstallation** - Customer needing new dryer vent installation

To switch, change line 8 in `customer-persona.ts`:

```typescript
// Import the function at the bottom
import { ALTERNATIVE_PERSONAS } from './customer-persona.js';

// In server.ts, change the call to:
getCustomerInstructions(ALTERNATIVE_PERSONAS.petOwner)
```

### Option 3: Create a New Persona

Add your own to `ALTERNATIVE_PERSONAS`:

```typescript
export const ALTERNATIVE_PERSONAS = {
  myCustomer: {
    name: "...",
    location: "...",
    // ... configure all fields
  }
};
```

## Persona Fields Explained

- **name**: Customer's full name
- **location**: City and address
- **issue**: The problem they're calling about
- **callPurpose**: What they want from the call
- **personality**: How they behave (friendly, frustrated, etc.)
- **concerns**: Special concerns (eco-friendly, pets, budget)
- **previousAttempts**: What they've tried before
- **goal**: What they want to achieve
- **interests**: How they respond to different suggestions
- **openingLine**: First thing they say
- **conversationStyle**: How they talk (short, detailed, etc.)

## Testing Different Scenarios

Use different personas to test:
- ✅ Upsell responses (cleaning, booster fan, etc.)
- ✅ Cross-sell opportunities (HVAC ducts for pet owners)
- ✅ Price objections
- ✅ Eco-friendly preferences
- ✅ Different service types
