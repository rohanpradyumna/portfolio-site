// Professional roles, newest first. One entry per company; `id` is the anchor
// on /experience, and the hat rack's receipts link to it.
// Briefs stick to what's true and public: YottaBuilder is in stealth, so no
// metrics there.

export interface Brief {
  problem: string;
  owned: string;
  call: string;
  result: string;
}

export interface Role {
  id: string;
  company: string;
  /** Short name for the badge and the homepage door. */
  short: string;
  monogram: string;
  color: string;
  role: string;
  period: string;
  /** What the work there was called. */
  work: string;
  tagline: string;
  brief: Brief;
  skills: string[];
  /** A product inside the role with a story of its own. */
  inside?: { id: string; name: string; tagline: string; role: string; brief: Brief; skills: string[] };
}

export const ROLES: Role[] = [
  {
    id: 'yotta',
    company: 'Yottaflex.ai',
    short: 'Yottaflex',
    monogram: 'Yf',
    color: '#c4472a',
    role: 'Product Manager & AI Consultant',
    period: 'Current · stealth',
    work: 'YottaBuilder',
    tagline: 'Turning requirements into production code',
    brief: {
      problem:
        'Agile teams spend most of their week typing code an AI could draft. The bottleneck has moved: it is knowing what to build and judging what comes back.',
      owned:
        'Product strategy and the roadmap. I translate messy, half-formed requirements into specs the system can actually build.',
      call:
        'Make people reviewers, not typists. AI writes the first draft, people own the judgment, and every roadmap call gets tested against that line.',
      result:
        'Still in stealth. Alongside the product, it is turning Yottaflex from a dev shop into an AI company.',
    },
    skills: ['LLMs', 'AI product', 'SDLC automation', 'Roadmapping'],
  },
  {
    id: 'nsp',
    company: 'NSP Systems',
    short: 'NSP',
    monogram: 'NS',
    color: '#7d4a96',
    role: 'AI Consultant',
    period: 'Consulting · 2023-2024',
    work: 'Voicebots & IVRs',
    tagline: 'Making Fortune 500 chatbots actually work',
    brief: {
      problem:
        'Fortune 500 voicebots and IVRs that technically worked but frustrated the people calling them, with no shared way to tell whether they were getting better.',
      owned:
        'RLHF strategy, eval frameworks, and governance for conversational AI programs, plus AI-native proofs of concept.',
      call:
        'Measure before you tune. Evals and governance came first, so chatbot quality was measured, not guessed.',
      result:
        'A telecom client’s voicebots and IVRs landed better with their users, and the POCs were scaled into production projects.',
    },
    skills: ['RLHF', 'Conversational AI', 'Evals', 'AI governance'],
  },
  {
    id: 'intripid',
    company: 'Intripid',
    short: 'Intripid',
    monogram: 'In',
    color: '#3d6fa8',
    role: 'Co-founder & Tech Lead',
    period: 'Founder · 2022-2023',
    work: 'AI travel planning app',
    tagline: '15K travelers found their next adventure',
    brief: {
      problem:
        'Trip planning is twenty tabs and a spreadsheet. Travelers know the mood they are in, not the itinerary they need.',
      owned: 'Co-founded it and led engineering: the app, the team, and a big share of the pitch.',
      call: 'Predict the next move instead of planning the whole trip up front. That bet became What’s Next.',
      result: '15K travelers, and Antler backing on the vision and early traction.',
    },
    skills: ['React Native', 'Node.js', 'MongoDB', 'ML'],
    inside: {
      id: 'whatsnext',
      name: 'What’s Next',
      tagline: 'Predicting a traveler’s next move',
      role: 'Product & engineering',
      brief: {
        problem: 'Travel apps plan the trip up front. Real trips change by the hour.',
        owned: 'Designed the feature end to end, from the idea to the signals the model reads.',
        call:
          'Use the signals a traveler already gives off (mood, location, patterns) instead of asking them to fill out a form.',
        result: 'Shipped inside Intripid. Still convinced it is a billion dollar idea.',
      },
      skills: ['Recommendation', 'ML', 'React Native'],
    },
  },
  {
    id: 'flock',
    company: 'Flock Shopping',
    short: 'Flock',
    monogram: 'Fl',
    color: '#3f7a48',
    role: 'Engineering Intern',
    period: 'First startup · intern',
    work: 'Social commerce platform',
    tagline: 'Where I learned to ship fast',
    brief: {
      problem: 'An early social commerce startup that needed to learn what shoppers wanted, fast.',
      owned: 'Shipped product as an early engineer on the platform.',
      call: 'Validate ideas in code first, polish later.',
      result: 'Learned to ship fast. Flock has since pivoted to AI image generation for beauty brands.',
    },
    skills: ['React', 'Node.js', 'PostgreSQL'],
  },
];
