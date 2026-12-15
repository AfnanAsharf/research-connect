// Adds clearly-labelled sample data to ResearchConnect.
// Safe to run more than once: it skips anything that already exists.
// Usage:  node seed.js            (needs MONGODB_URI in .env or the environment)
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) { console.error('MONGODB_URI is not set.'); process.exit(1); }

// Your real account (optional). If set and the account exists, its profile is filled in.
const OWN_EMAIL = (process.env.OWN_EMAIL || 'afnanashrf37@gmail.com').toLowerCase();
const CONTACT_EMAIL = OWN_EMAIL;

// --- Schemas copied from server.js (same fields, same collections) ---
const User = mongoose.model('User', new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password_hash: { type: String, required: true },
  first_name: { type: String, default: '' }, last_name: { type: String, default: '' },
  institution: { type: String, default: '' }, position: { type: String, default: '' },
  bio: { type: String, default: '' },
  research_fields: { type: [String], default: [] }, skills: { type: [String], default: [] },
  h_index: { type: Number, default: 0 }, total_publications: { type: Number, default: 0 },
  profile_completeness: { type: Number, default: 20 },
  avatar_data: { type: Buffer, default: null }, avatar_mime: { type: String, default: '' },
  created_at: { type: Date, default: Date.now }
}));
const Job = mongoose.model('Job', new mongoose.Schema({
  posted_by_user_id: { type: String, required: true },
  organization_name: { type: String, default: 'Organization' },
  title: { type: String, required: true }, description: { type: String, required: true },
  job_type: { type: String, required: true }, location: { type: String, default: 'Remote' },
  is_remote: { type: Boolean, default: false }, salary_min: Number, salary_max: Number,
  required_fields: { type: [String], default: [] }, application_email: { type: String, default: '' },
  is_active: { type: Boolean, default: true }, created_at: { type: Date, default: Date.now }, expires_at: Date
}));
const Project = mongoose.model('Project', new mongoose.Schema({
  user_id: { type: String, required: true }, title: { type: String, required: true },
  description: { type: String, required: true }, field: { type: String, default: '' },
  status: { type: String, enum: ['ongoing', 'completed', 'seeking-collaborators'], default: 'ongoing' },
  created_at: { type: Date, default: Date.now }
}));

function completeness(u) {
  let c = 0;
  if (u.first_name) c += 10; if (u.last_name) c += 10;
  if (u.institution) c += 15; if (u.position) c += 15;
  if (u.bio && u.bio.length > 50) c += 20;
  if (u.research_fields.length) c += 20;
  if (u.total_publications > 0) c += 10;
  return Math.min(c, 100);
}

const DEMO_USERS = [
  { email: 'demo.a@example.com', first_name: 'Demo', last_name: 'Researcher A', institution: 'Sample University', position: 'Postdoc',
    bio: 'Sample profile. Studies host-microbe interactions in the gut and how the microbiome shapes inflammation.',
    research_fields: ['Microbiome', 'Immunology'], skills: ['16S sequencing', 'qPCR'] },
  { email: 'demo.b@example.com', first_name: 'Demo', last_name: 'Researcher B', institution: 'Sample Institute of Science', position: 'PhD Student',
    bio: 'Sample profile. Works on protein structure prediction and docking for drug targets.',
    research_fields: ['Structural biology', 'Drug discovery'], skills: ['PyMOL', 'GROMACS'] },
  { email: 'demo.c@example.com', first_name: 'Demo', last_name: 'Researcher C', institution: 'Sample College of Life Sciences', position: 'Assistant Professor',
    bio: 'Sample profile. Runs a lab focused on antimicrobial resistance surveillance in clinical isolates.',
    research_fields: ['Antimicrobial resistance', 'Clinical microbiology'], skills: ['MIC testing', 'Genomic epidemiology'] },
];

const OWN_PROFILE = {
  institution: 'CVJ Centre for Synthetic Biology and Biomanufacturing, CUSAT-TBI',
  position: 'Research Intern',
  bio: 'M.Sc. Microbiology graduate working on microbial drug discovery and bioinformatics. Built ResearchConnect and an RNA-seq analysis web app. Looking for PhD opportunities.',
  research_fields: ['Microbial drug discovery', 'Bioinformatics', 'Antimicrobial resistance'],
  skills: ['Python', 'Molecular docking', 'Comparative genomics', 'RNA-seq', 'Node.js']
};

const PROJECTS = [
  { by: 'demo.a@example.com', title: '[Sample] Gut microbiome and inflammation', field: 'Microbiome', status: 'seeking-collaborators',
    description: 'Sample project. Looking for bioinformatics help to analyse 16S data from an inflammation study.' },
  { by: 'demo.b@example.com', title: '[Sample] AI-assisted docking pipeline', field: 'Drug discovery', status: 'ongoing',
    description: 'Sample project. Benchmarking docking tools against known COX-2 inhibitors.' },
  { by: 'demo.c@example.com', title: '[Sample] Hospital AMR trends', field: 'Antimicrobial resistance', status: 'ongoing',
    description: 'Sample project. Tracking resistance patterns across clinical isolates.' },
];

const JOBS = [
  { by: 'demo.a@example.com', title: '[Sample] PhD position, Microbial Genomics', job_type: 'phd', org: 'Sample University',
    required_fields: ['Genomics', 'Bioinformatics'], description: 'Sample listing, not a real vacancy. A PhD project on microbial comparative genomics.' },
  { by: 'demo.b@example.com', title: '[Sample] Research Scientist, Drug Discovery', job_type: 'research-scientist', org: 'Sample Institute of Science',
    required_fields: ['Pharmacology', 'CADD'], description: 'Sample listing, not a real vacancy. Computational drug discovery role.' },
  { by: 'demo.c@example.com', title: '[Sample] Postdoc, Immunology', job_type: 'postdoc', org: 'Sample College of Life Sciences',
    required_fields: ['Immunology', 'Cytokines'], description: 'Sample listing, not a real vacancy. Postdoc studying cytokine signalling.' },
];

(async () => {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const ids = {};

  for (const d of DEMO_USERS) {
    let u = await User.findOne({ email: d.email });
    if (!u) {
      // Random password, never shown: demo accounts are not meant to be logged into.
      const hash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
      u = new User({ ...d, password_hash: hash, total_publications: 0 });
      u.profile_completeness = completeness(u);
      await u.save();
      console.log('created user', d.email);
    } else console.log('exists  user', d.email);
    ids[d.email] = u._id.toString();
  }

  const own = await User.findOne({ email: OWN_EMAIL });
  if (own) {
    Object.assign(own, OWN_PROFILE);
    own.profile_completeness = completeness(own);
    await own.save();
    console.log('updated your profile', OWN_EMAIL);
  } else console.log('no account found for', OWN_EMAIL, '(skipped your profile, set OWN_EMAIL if different)');

  for (const p of PROJECTS) {
    if (await Project.findOne({ title: p.title })) { console.log('exists  project', p.title); continue; }
    await Project.create({ user_id: ids[p.by], title: p.title, description: p.description, field: p.field, status: p.status });
    console.log('created project', p.title);
  }

  for (const j of JOBS) {
    if (await Job.findOne({ title: j.title })) { console.log('exists  job', j.title); continue; }
    const expires = new Date(); expires.setDate(expires.getDate() + 30);
    await Job.create({ posted_by_user_id: ids[j.by], organization_name: j.org, title: j.title, description: j.description,
      job_type: j.job_type, location: 'Sample location', required_fields: j.required_fields,
      application_email: CONTACT_EMAIL, expires_at: expires });
    console.log('created job', j.title);
  }

  await mongoose.disconnect();
  console.log('Done.');
})().catch(e => { console.error(e); process.exit(1); });
