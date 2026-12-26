import { ALL_FINANCIAL_STORIES } from '../src/server/services/mb_story_seed';
import { MB_PILLAR_LABELS, type MBPillar } from '../src/shared/mbRahasyaTypes';

const ALL = ALL_FINANCIAL_STORIES;
const EXPECTED_PILLARS = Object.keys(MB_PILLAR_LABELS) as MBPillar[];
const MYTH_RE = /\b(mahabharata|mahabharat|ramayana|ramayan|krishna|hanuman|ravana|ravan|arjun|pandava|kaurava|kurukshetra|ayodhya|lanka|draupadi|bhishma|shakuni|duryodhana|yudhishthira|suryaputra)\b/i;

const keys = new Set<string>();
const titles = new Set<string>();
const pillarCounts: Record<string, number> = {};
const issues: string[] = [];

for (const s of ALL) {
  if (keys.has(s.storyKey)) issues.push(`Duplicate key: ${s.storyKey}`);
  keys.add(s.storyKey);

  const normTitle = s.title.trim().toLowerCase();
  if (titles.has(normTitle)) issues.push(`Duplicate title: ${s.title}`);
  titles.add(normTitle);

  pillarCounts[s.pillar] = (pillarCounts[s.pillar] || 0) + 1;

  const blob = JSON.stringify(s);
  if (MYTH_RE.test(blob)) {
    issues.push(`Mythology token found in ${s.storyKey}`);
  }
  if (/arth\s*rahasya|arth\s*studio|अर्थ\s*रहस्य/i.test(blob)) {
    issues.push(`Old brand name found in ${s.storyKey}`);
  }
  if (!/[\u0900-\u097F]/.test(s.title)) {
    issues.push(`Missing Devanagari Hindi title in ${s.storyKey}`);
  }
  if (!s.script.titleHinglish || /[\u0900-\u097F]/.test(s.script.titleHinglish)) {
    issues.push(`Invalid Hinglish title in ${s.storyKey}`);
  }
  if (!s.script.scenes || s.script.scenes.length < 6) {
    issues.push(`Fewer than 6 acts in ${s.storyKey}`);
  }
}

console.log(`TOTAL STORIES: ${ALL.length}`);
console.log(`UNIQUE KEYS: ${keys.size}`);
console.log(`UNIQUE TITLES: ${titles.size}`);
console.log(`CATEGORIES: ${Object.keys(pillarCounts).length} / ${EXPECTED_PILLARS.length}`);
console.log(`PILLAR COUNTS:`, pillarCounts);
console.log(`ISSUES (${issues.length}):`, issues.slice(0, 20));

if (ALL.length !== 5 || issues.length > 0) {
  process.exit(1);
}
