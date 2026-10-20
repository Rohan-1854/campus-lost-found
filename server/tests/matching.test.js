/**
 * Acceptance: "Match suggestions returned for at least 70% of seeded matching pairs."
 * Text, attribute, place and time only (no photos), which is what version 1 is measured on.
 * Each lost report is scored against every found item; it counts as matched when its own
 * found item scores above the threshold.
 */
import { describe, expect, it } from 'vitest';
import { MATCH_THRESHOLD, colourSimilarity, scoreMatch, textSimilarity, timeSimilarity } from '../src/services/matching.js';

const cat = (name) => ({ _id: name, name });
const block = (name, lat, lng) => ({ _id: name, name, location: { lat, lng } });

const B = {
  CSE: block('CSE Block', 31.2557, 75.7055),
  ECE: block('ECE Block', 31.2562, 75.7068),
  LIB: block('Central Library', 31.2544, 75.7021),
  FC1: block('Food Court 1', 31.2547, 75.7076),
  BH2: block('Boys Hostel 2', 31.2594, 75.7029),
  GH1: block('Girls Hostel 1', 31.2487, 75.7079),
  PKG: block('Main Parking', 31.2478, 75.7006),
  SPT: block('Sports Complex', 31.2575, 75.7084),
  MESS: block('Boys Mess', 31.2583, 75.7039),
  PARK: block('Central Park', 31.2532, 75.7053),
};

const t = (h) => new Date(Date.UTC(2026, 9, 15, 0, 0) + h * 3600 * 1000);

// [lost report, the found item it really is]
const PAIRS = [
  [
    { title: 'Black backpack', color: 'black', brand: 'Wildcraft', description: 'two zips, laptop sleeve', category: cat('bag'), lostBlock: B.CSE, lostFrom: t(9), lostTo: t(12) },
    { title: 'Black rucksack', color: 'Black', brand: 'Wildcraft', description: 'medium size with padded back', category: cat('bag'), foundBlock: B.CSE, foundAt: t(13) },
  ],
  [
    { title: 'iPhone 13 blue', color: 'blue', brand: 'Apple', description: 'clear case', category: cat('phone'), lostBlock: B.LIB, lostFrom: t(10), lostTo: t(14) },
    { title: 'Blue phone in a clear case', color: 'Blue', brand: '', description: '', category: cat('phone'), foundBlock: B.LIB, foundAt: t(15) },
  ],
  [
    { title: 'Steel water bottle', color: 'silver', brand: 'Milton', description: 'dented near the bottom', category: cat('bottle'), lostBlock: B.SPT, lostFrom: t(6), lostTo: t(8) },
    { title: 'Grey metal bottle', color: 'grey', brand: 'Milton', description: '1 litre flask', category: cat('bottle'), foundBlock: B.SPT, foundAt: t(9) },
  ],
  [
    { title: 'Brown leather wallet', color: 'brown', brand: 'Woodland', description: '', category: cat('wallet'), lostBlock: B.FC1, lostFrom: t(13), lostTo: t(14) },
    { title: 'Wallet', color: 'tan', brand: 'Woodland', description: 'leather, bifold', category: cat('wallet'), foundBlock: B.FC1, foundAt: t(14.5) },
  ],
  [
    { title: 'White earbuds case', color: 'white', brand: 'boAt', description: 'Airdopes', category: cat('earphones'), lostBlock: B.ECE, lostFrom: t(11), lostTo: t(16) },
    { title: 'White earphones case', color: 'White', brand: 'boAt', description: 'small charging case', category: cat('earphones'), foundBlock: B.CSE, foundAt: t(17) },
  ],
  [
    { title: 'Student ID card', color: 'blue', brand: '', description: 'blue lanyard', category: cat('id-card'), lostBlock: B.MESS, lostFrom: t(19), lostTo: t(21) },
    { title: 'ID card with lanyard', color: 'Navy', brand: '', description: 'college ID', category: cat('id-card'), foundBlock: B.MESS, foundAt: t(21.5) },
  ],
  [
    { title: 'Bunch of keys', color: 'silver', brand: '', description: 'three keys, red keychain', category: cat('keys'), lostBlock: B.PKG, lostFrom: t(8), lostTo: t(9) },
    { title: 'Keys on a red keyring', color: '', brand: '', description: '3 keys', category: cat('keys'), foundBlock: B.PKG, foundAt: t(10) },
  ],
  [
    { title: 'Dell laptop', color: 'black', brand: 'Dell', description: 'Inspiron 15 with stickers', category: cat('laptop'), lostBlock: B.LIB, lostFrom: t(15), lostTo: t(18) },
    { title: 'Black Dell laptop', color: 'Black', brand: 'Dell', description: '', category: cat('laptop'), foundBlock: B.LIB, foundAt: t(18.2) },
  ],
  [
    { title: 'Spectacles in a case', color: 'black', brand: 'Lenskart', description: 'round frame', category: cat('other'), lostBlock: B.CSE, lostFrom: t(9), lostTo: t(13) },
    { title: 'Glasses with black frame', color: 'Black', brand: 'Lenskart', description: 'in a hard case', category: cat('other'), foundBlock: B.CSE, foundAt: t(14) },
  ],
  [
    { title: 'Grey hoodie', color: 'grey', brand: 'H&M', description: 'size M', category: cat('clothing'), lostBlock: B.PARK, lostFrom: t(16), lostTo: t(19) },
    { title: 'Gray sweatshirt', color: 'Gray', brand: 'H&M', description: 'hooded', category: cat('clothing'), foundBlock: B.PARK, foundAt: t(20) },
  ],
  [
    { title: 'Casio watch', color: 'black', brand: 'Casio', description: 'digital, rubber strap', category: cat('jewellery'), lostBlock: B.SPT, lostFrom: t(7), lostTo: t(9) },
    { title: 'Black digital watch', color: 'Black', brand: 'Casio', description: '', category: cat('jewellery'), foundBlock: B.SPT, foundAt: t(11) },
  ],
  [
    { title: 'DBMS notes', color: 'red', brand: 'Classmate', description: 'spiral notebook, name inside', category: cat('books'), lostBlock: B.CSE, lostFrom: t(10), lostTo: t(12) },
    { title: 'Red Classmate notebook', color: 'Red', brand: 'Classmate', description: 'spiral', category: cat('books'), foundBlock: B.ECE, foundAt: t(13) },
  ],
  [
    { title: 'Phone charger', color: 'white', brand: 'Samsung', description: '25W adapter with cable', category: cat('charger'), lostBlock: B.BH2, lostFrom: t(20), lostTo: t(23) },
    { title: 'White charging adapter', color: 'White', brand: 'Samsung', description: 'type C cable attached', category: cat('charger'), foundBlock: B.BH2, foundAt: t(24) },
  ],
  [
    { title: 'Pink purse', color: 'pink', brand: '', description: 'small, zip', category: cat('wallet'), lostBlock: B.GH1, lostFrom: t(17), lostTo: t(20) },
    { title: 'Small pink wallet', color: 'Pink', brand: '', description: 'zip closure', category: cat('wallet'), foundBlock: B.GH1, foundAt: t(21) },
  ],
  [
    { title: 'Navy blue jacket', color: 'navy', brand: 'Puma', description: '', category: cat('clothing'), lostBlock: null, lostFrom: t(8), lostTo: t(20) },
    { title: 'Blue jacket', color: 'Blue', brand: 'Puma', description: 'zip up', category: cat('clothing'), foundBlock: B.FC1, foundAt: t(18) },
  ],
  [
    { title: 'Mobile phone', color: 'black', brand: 'OnePlus', description: 'cracked screen', category: cat('phone'), lostBlock: B.FC1, lostFrom: t(12), lostTo: t(13) },
    { title: 'Black OnePlus phone', color: 'Black', brand: 'OnePlus', description: 'screen damaged', category: cat('phone'), foundBlock: B.FC1, foundAt: t(13.5) },
  ],
  [
    { title: 'Umbrella', color: 'green', brand: '', description: 'foldable', category: cat('other'), lostBlock: B.LIB, lostFrom: t(9), lostTo: t(17) },
    { title: 'Green folding umbrella', color: 'Green', brand: '', description: '', category: cat('other'), foundBlock: B.LIB, foundAt: t(17.5) },
  ],
  [
    { title: 'Sipper bottle', color: 'purple', brand: 'Cello', description: 'with straw', category: cat('bottle'), lostBlock: B.ECE, lostFrom: t(11), lostTo: t(12) },
    { title: 'Purple water bottle', color: 'Violet', brand: 'Cello', description: 'straw lid', category: cat('bottle'), foundBlock: B.ECE, foundAt: t(15) },
  ],
  [
    { title: 'AirPods', color: 'white', brand: 'Apple', description: '', category: cat('earphones'), lostBlock: B.MESS, lostFrom: t(13), lostTo: t(14) },
    { title: 'Apple earbuds case', color: 'White', brand: 'Apple', description: '', category: cat('earphones'), foundBlock: B.BH2, foundAt: t(16) },
  ],
  [
    { title: 'Black bag', color: 'black', brand: '', description: 'gym bag with shoes inside', category: cat('bag'), lostBlock: B.SPT, lostFrom: t(18), lostTo: t(19) },
    { title: 'Black sports bag', color: 'Black', brand: 'Nike', description: 'duffel', category: cat('bag'), foundBlock: B.SPT, foundAt: t(19.5) },
  ],
];

describe('matching engine acceptance', () => {
  it('suggests the right found item for at least 70% of seeded pairs', () => {
    const found = PAIRS.map(([, f]) => f);
    let hits = 0;
    let topHits = 0;
    const misses = [];
    PAIRS.forEach(([lost, own], i) => {
      const scores = found.map((f) => scoreMatch(lost, f).score);
      const ownScore = scores[i];
      if (ownScore >= MATCH_THRESHOLD) hits += 1;
      else misses.push(`${lost.title} -> ${own.title}: ${ownScore}`);
      if (Math.max(...scores) === ownScore) topHits += 1;
    });
    const recall = hits / PAIRS.length;
    console.log(`recall ${(recall * 100).toFixed(0)}% (${hits}/${PAIRS.length}), own item ranked first ${topHits}/${PAIRS.length}`);
    if (misses.length) console.log('missed:', misses);
    expect(recall).toBeGreaterThanOrEqual(0.7);
    expect(topHits / PAIRS.length).toBeGreaterThanOrEqual(0.8);
  });

  it('keeps false suggestions low across unrelated pairs', () => {
    let falsePositives = 0;
    let total = 0;
    PAIRS.forEach(([lost], i) => {
      PAIRS.forEach(([, f], j) => {
        if (i === j) return;
        total += 1;
        if (scoreMatch(lost, f).score >= MATCH_THRESHOLD) falsePositives += 1;
      });
    });
    console.log(`false suggestions ${falsePositives}/${total}`);
    expect(falsePositives / total).toBeLessThan(0.05);
  });

  it('never suggests an item found before it was lost', () => {
    const [lost, f] = PAIRS[0];
    const r = scoreMatch({ ...lost, lostFrom: t(20), lostTo: t(22) }, { ...f, foundAt: t(5) });
    expect(r.score).toBeLessThan(MATCH_THRESHOLD);
  });

  it('understands synonyms and colour families', () => {
    expect(textSimilarity('mobile phone', 'black smartphone')).toBeGreaterThan(0.4);
    expect(textSimilarity('backpack', 'rucksack')).toBeGreaterThan(0.9);
    expect(colourSimilarity('navy', 'blue')).toBe(1);
    expect(colourSimilarity('grey', 'silver')).toBe(1);
    expect(colourSimilarity('red', 'blue')).toBe(0);
  });

  it('scores time windows', () => {
    expect(timeSimilarity(t(10), t(12), t(11)).score).toBe(1);
    expect(timeSimilarity(t(10), t(12), t(36)).score).toBeLessThan(1);
    expect(timeSimilarity(t(10), t(12), t(2)).impossible).toBe(true);
  });
});
