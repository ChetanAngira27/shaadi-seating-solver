// A realistic winter wedding to try the app with: 400 guests, 44 tables of 10.
// The hall: main door on the left (cold draught), angithis (heaters) on the right,
// the stage at the front, with a ramp so the front row of tables is wheelchair-accessible
// and the VIP row (closest to the stage).
import { makeRng } from './rng.js'

const SURNAMES = ['Sharma', 'Verma', 'Gupta', 'Agarwal', 'Kapoor', 'Mehra', 'Chopra', 'Bansal', 'Saxena', 'Joshi',
  'Iyer', 'Nair', 'Reddy', 'Rao', 'Pillai', 'Menon', 'Das', 'Banerjee', 'Mukherjee', 'Ghosh', 'Sen', 'Bose',
  'Patel', 'Shah', 'Desai', 'Mehta', 'Trivedi', 'Pandey', 'Mishra', 'Tiwari', 'Dubey', 'Srivastava', 'Sinha',
  'Yadav', 'Chauhan', 'Rathore', 'Rajput', 'Thakur', 'Gill', 'Sandhu', 'Grewal', 'Ahluwalia', 'Arora', 'Sethi',
  'Bhalla', 'Kohli', 'Tandon', 'Seth', 'Jain', 'Goel', 'Mittal', 'Singhal', 'Garg', 'Kulkarni', 'Deshpande', 'Patil']
const MEN = ['Rahul', 'Amit', 'Vikram', 'Rohit', 'Sanjay', 'Anil', 'Manoj', 'Deepak', 'Arjun', 'Karan', 'Nikhil', 'Varun',
  'Ajay', 'Ravi', 'Sunil', 'Pankaj', 'Gaurav', 'Harish', 'Mohit', 'Naveen', 'Prakash', 'Vivek', 'Yash', 'Akash']
const WOMEN = ['Priya', 'Neha', 'Pooja', 'Anjali', 'Sunita', 'Kavita', 'Meena', 'Rekha', 'Shalini', 'Divya', 'Ritu', 'Swati',
  'Nisha', 'Asha', 'Geeta', 'Seema', 'Sneha', 'Aarti', 'Komal', 'Shweta', 'Payal', 'Isha', 'Tanvi', 'Megha']
const OLD_MEN = ['Ramesh', 'Mahesh', 'Suresh', 'Om Prakash', 'Hari', 'Krishan', 'Jagdish', 'Shyam']
const OLD_WOMEN = ['Kamla', 'Shanti', 'Savitri', 'Sushila', 'Pushpa', 'Lata', 'Usha', 'Saroj']
const KIDS = ['Aarav', 'Vihaan', 'Anaya', 'Diya', 'Kabir', 'Myra', 'Reyansh', 'Saanvi', 'Ishaan', 'Kiara', 'Advik', 'Pari']

export function sampleTables() {
  const tables = []
  let n = 1
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 11; x++) {
      tables.push({
        id: `t${n}`,
        name: `Table ${n}`,
        capacity: 10,
        zone: x === 0 ? 'draughty' : x >= 9 ? 'warm' : 'mild',
        accessible: y === 0,
        nearStage: y === 0,
        x, y,
      })
      n++
    }
  }
  return tables
}

export function sampleWedding(seed = 2026) {
  const rng = makeRng(seed)
  const pick = (arr) => arr[Math.floor(rng() * arr.length)]
  const guests = []
  let id = 1
  const add = (name, family, side, tags = []) => {
    const g = { id: `g${id++}`, name, family, side, tags }
    guests.push(g)
    return g
  }

  const addFamily = (surname, size, side, { grandparents = 0, kids = 0 } = {}) => {
    const fam = `${surname} family`
    const members = []
    for (let i = 0; i < grandparents; i++) {
      const woman = i % 2 === 0
      members.push(add(`${woman ? pick(OLD_WOMEN) : pick(OLD_MEN)} ${surname} (${woman ? 'Dadi' : 'Dadaji'})`, fam, side, ['elderly']))
    }
    for (let i = 0; i < kids; i++) members.push(add(`${pick(KIDS)} ${surname}`, fam, side, ['child']))
    while (members.length < size) {
      const adult = add(`${rng() < 0.5 ? pick(MEN) : pick(WOMEN)} ${surname}`, fam, side)
      if (rng() < 0.12) adult.tags.push('prefersWarm')
      members.push(adult)
    }
    return members
  }

  // The bride's and the groom's own families: joint families too big for one table, and VIPs.
  const vip = (ms) => ms.forEach((g) => g.tags.unshift('vip'))
  vip(addFamily('Agarwal', 13, 'bride', { grandparents: 2, kids: 4 }))
  vip(addFamily('Reddy', 12, 'groom', { grandparents: 2, kids: 3 }))

  // The two uncles who must not share a table, each with family (and grandparents who want warmth).
  const khanna = addFamily('Khanna', 6, 'bride', { grandparents: 1, kids: 1 })
  const mama = add('Rajesh Khanna (Bade Mama)', 'Khanna family', 'bride')
  khanna.push(mama)
  const bhatia = addFamily('Bhatia', 6, 'bride', { grandparents: 1, kids: 1 })
  const chacha = add('Suresh Bhatia (Chacha ji)', 'Bhatia family', 'bride')
  bhatia.push(chacha)

  // Friends: one "keep together" pair across groups.
  const aman = add('Aman (bride\'s school friend)', 'Bride\'s college friends', 'bride')
  for (let i = 0; i < 7; i++) add(`${pick(i % 2 ? WOMEN : MEN)} (bride's college friend)`, 'Bride\'s college friends', 'bride')
  for (let i = 0; i < 8; i++) add(`${pick(i % 2 ? WOMEN : MEN)} (groom's office)`, 'Groom\'s office', 'groom')
  const zoya = add('Zoya (groom\'s office)', 'Groom\'s office', 'groom')

  // Everyone else: families of 2-9, about half with grandparents.
  let side = 'groom'
  const used = new Set(['Agarwal', 'Reddy', 'Khanna', 'Bhatia', 'Malhotra'])
  while (guests.length < 400) {
    let surname = pick(SURNAMES)
    while (used.has(surname)) surname = `${pick(SURNAMES)}-${Math.floor(rng() * 90 + 10)}`
    used.add(surname)
    const size = Math.min(400 - guests.length, 2 + Math.floor(rng() * 8))
    // Winter weddings: lots of grandparents, all wanting the few warm tables.
    const grandparents = size >= 3 && rng() < 0.85 ? 1 + Math.floor(rng() * 2) : 0
    const kids = size >= 4 ? Math.floor(rng() * 3) : 0
    addFamily(surname, size, side, { grandparents, kids })
    side = side === 'groom' ? 'bride' : 'groom'
  }

  // Five wheelchair users: three grandparents and two adults.
  const elders = guests.filter((g) => g.tags.includes('elderly'))
  const adults = guests.filter((g) => g.tags.every((t) => t === 'vip'))
  for (const g of [elders[3], elders[11], elders[20], adults[30], adults[90]]) g.tags.push('wheelchair')

  return {
    guests,
    tables: sampleTables(),
    rules: {
      apart: [[mama.id, chacha.id]],
      together: [[aman.id, zoya.id]],
    },
    options: { kidsTable: false },
  }
}

// The family that RSVPs at the last minute (for the "late RSVP" demo).
export function lateRsvpFamily() {
  return [
    { name: 'Kaushalya Malhotra (Nani)', family: 'Malhotra family', side: 'groom', tags: ['elderly', 'wheelchair'] },
    { name: 'Inder Malhotra (Nana ji)', family: 'Malhotra family', side: 'groom', tags: ['elderly'] },
    { name: 'Vikram Malhotra', family: 'Malhotra family', side: 'groom', tags: [] },
    { name: 'Ritu Malhotra', family: 'Malhotra family', side: 'groom', tags: ['prefersWarm'] },
    { name: 'Kabir Malhotra', family: 'Malhotra family', side: 'groom', tags: ['child'] },
    { name: 'Pari Malhotra', family: 'Malhotra family', side: 'groom', tags: ['child'] },
  ]
}
