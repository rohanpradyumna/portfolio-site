import { EMAIL } from './links';

/** What /consulting says. Only things already true and public elsewhere on the site. */
export const CONSULTING_COPY = {
  title: 'Work with me',
  lede: 'AI consulting. Three things I can help with.',
  helps: ['Find out if your AI is any good', 'Get a demo into production', 'Pressure-test an idea first'],
  example: {
    // The telecom company was NSP's client, so say so.
    text: 'At NSP Systems, I worked directly with a Fortune 500 telecom client on their voicebots, from first POC to production.',
    link: { href: '/experience#nsp', label: 'See how' },
  },
  button: 'Email me about a project',
  reply: 'I actually reply.',
};

const SUBJECT = 'AI project';
const STARTER = ['Hi Rohan,', '', 'What we’re building:', '', 'Where we’re stuck:', '', ''].join('\r\n');

/** Opens a started email, rather than a blank one. */
export const PROJECT_EMAIL = `mailto:${EMAIL}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(STARTER)}`;
