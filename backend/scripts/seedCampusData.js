require('dotenv').config();
const connectDB = require('../config/db');
const Organization = require('../models/Organization');
const Event = require('../models/Event');
const User = require('../models/User');

const organizations = [
  { name: 'Student Council', type: 'Committee', description: 'A constitutional forum for student representation, leadership, and participatory governance.', convenors: ['Dr. Aditya Sontakke', 'Prof. Dipti Periwal', 'Prof. Roshna Ravindran', 'Prof. Archana Chandrabhanu'], studentPOCs: [] },
  { name: 'Placecomm', type: 'Committee', description: 'A professional bridge between the institute and corporate partners.', convenors: ['Dr. Ira Kumar (Head)', 'Dr. Irina Rana (Assistant Manager)', 'Ms. Meenakshi Tarde (Junior Executive)', 'Mr. Ninad Patkar (Junior Executive)'], studentPOCs: [] },
  { name: 'Cultural Comm.', type: 'Committee', description: 'Encourages creativity, inclusiveness, and student talent through cultural festivals, theme days, and inter-collegiate programs.', convenors: ['Dr. Sarita Kumari', 'Dr. Shalini Gulecha', 'Prof. Archana Chandrabhanu'], studentPOCs: [{ name: 'Anushka Gawande', title: 'POC', division: 'MMS' }, { name: 'Dhananjay Chavan', title: 'POC', division: 'MCA' }] },
  { name: 'CSR Committee', type: 'Committee', description: 'Nurtures social responsibility, ethical conduct, sustainability, and civic engagement in the campus community.', convenors: ['Prof. Pankaj Srivastava', 'Prof. Vidhya Rao', 'Dr. Saraswathy Murlidharan'], studentPOCs: [{ name: 'Sakshi K.', title: 'POC', division: 'MMS' }, { name: 'Shankar K.', title: 'POC', division: 'MMS' }, { name: 'Abhishek C.', title: 'POC', division: 'MCA' }, { name: 'Tulsi D.', title: 'POC', division: 'MCA' }] },
  { name: 'Sports Comm.', type: 'Committee', description: 'Promotes physical well-being, teamwork, sportsmanship, and holistic development through active participation.', convenors: ['Prof. Pankaj R.', 'Dr. Aditya Sontakke'], studentPOCs: [{ name: 'Raymond Saravanan', title: 'POC', division: 'MMS' }, { name: 'Om Solkar', title: 'POC', division: 'MCA' }] },
  { name: 'Alumni Comm.', type: 'Committee', description: 'Builds lifelong connections between the college and former students through events, reunions, and networking.', convenors: ['Dr. Christina Shiju', 'Prof. Snigdha Ramesh'], studentPOCs: [{ name: 'Manthan Patnekar', title: 'Head', division: '' }, { name: 'Dishant Morankar', title: 'POC', division: 'MMS' }, { name: 'Ashwin Biju', title: 'POC', division: 'MCA' }] },
  { name: 'Women Empowerment Comm.', type: 'Committee', description: 'Promotes gender equality and a safe, inclusive campus through awareness, self-defense, anti-harassment, and empowerment activities.', convenors: ['Prof. Sujatha Rao', 'Dr. Shilpa Mahalle', 'Prof. Dipti Periwal', 'Dr. Sanju Gupta', 'Mrs. Rachna Jadhav'], studentPOCs: [{ name: 'Srishty Singh', title: 'POC', division: '' }, { name: 'Arvind Iyamperumal', title: 'POC', division: '' }] },
  { name: 'External Events Comm.', type: 'Committee', description: 'Plans and manages events involving external participants, colleges, partners, and stakeholders.', convenors: ['Dr. Shalini Gulecha', 'Dr. L. S. Swasthimathi', 'Prof. Divya Nair'], studentPOCs: [{ name: 'Jas Dharmesh Gohil', title: 'POC', division: 'MCA' }, { name: 'Snegha Subramanian', title: 'POC', division: 'MMS' }] },
  { name: 'Library Comm.', type: 'Committee', description: 'Supports knowledge, discipline, resource management, and a purposeful culture of reading.', convenors: ['Dr. Pallavi Jadhav', 'Dr. Snehil Dahima', 'Dr. Shalini Gulecha', 'Prof. Manoj Bagesar', 'Dr. Vikram Hande', 'Prof. Divya Nair'], studentPOCs: [{ name: 'Nandhini Yadavar', title: 'POC', division: 'MMS' }, { name: 'Karnan Madhavan', title: 'POC', division: 'MCA' }] },
  { name: 'FINSCOM', type: 'Club', description: 'A finance club for learning and sharing through quizzes, market discussions, and work on the college financial magazine.', convenors: ['Dr. Madhavi Dhole'], studentPOCs: [{ name: 'Lavanya Lakshmi Narayanan', title: 'POC', division: 'MMS' }, { name: 'Abhishek C.', title: 'POC', division: 'MCA' }] },
  { name: 'Drama Club', type: 'Club', description: 'A creative space for acting, storytelling, stagecraft, and meaningful student performances.', convenors: ['Prof. Snigdha Ramesh'], studentPOCs: [{ name: 'Karan Khandelwal', title: 'POC', division: '' }, { name: 'Dhananjay Chavan', title: 'Creative Head', division: '' }] },
  { name: 'Debate Club', type: 'Club', description: 'Builds clear thinking, active listening, and confident expression through thoughtful dialogue and debate.', convenors: [], studentPOCs: [{ name: 'Akarshan Vaid', title: 'POC', division: '' }, { name: 'Michelle Barretto', title: 'POC', division: '' }] },
  { name: 'Music Club', type: 'Club', description: 'A collaborative space for musical expression, performance, teamwork, and cultural appreciation.', convenors: [], studentPOCs: [{ name: 'Nandini Iyer', title: 'General Secretary', division: '' }, { name: 'Aryan Kadam', title: 'POC', division: '' }] },
  { name: 'Branding & Social Media Committee', type: 'Committee', description: 'Details to be confirmed.', convenors: [], studentPOCs: [] },
  { name: 'Tech Club', type: 'Club', description: 'MCA-exclusive club. Further details to be confirmed.', convenors: [], studentPOCs: [] },
];

const showcases = [
  ['Student Council', 'Aurora Nights'],
  ['Placecomm', 'Guruvandana'],
  ['Cultural Comm.', 'Ikyam'], ['Cultural Comm.', 'Traditional Day'],
  ['CSR Committee', 'Joy Of Giving'],
  ['Sports Comm.', 'Staff Sports Meet', '2026-03-18'],
  ['Alumni Comm.', 'SIESCOMS Alumni Meet 2026'],
  ['Women Empowerment Comm.', 'SheTrade Expo'],
  ['Library Comm.', 'Book Exhibition'], ['Library Comm.', 'Book Donation Drive'], ['Library Comm.', 'Tribute to Ratan Tata'], ["Library Comm.", "Young Readers' Day"],
  ['FINSCOM', 'Finanza Frenzy', '2025-03-20'],
  ['Debate Club', 'The Great Debate'],
  ['Music Club', 'Jashn-e-Jam'],
];

async function seed() {
  await connectDB();
  const byName = new Map();
  for (const record of organizations) {
    const faculty_coordinator = record.convenors.length ? record.convenors[0] : 'To be confirmed';
    const organization = await Organization.findOneAndUpdate(
      { name: record.name },
      { $set: { ...record, faculty_coordinator }, $setOnInsert: { max_capacity: 50 } },
      { upsert: true, new: true, runValidators: true }
    );
    byName.set(record.name, organization);
    for (const poc of record.studentPOCs) {
      const escapedPocName = poc.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let student = await User.findOne({ full_name: new RegExp(`^${escapedPocName}$`, 'i') });
      if (!student && /\.$/.test(poc.name)) {
        const [firstName, surnameInitial] = poc.name.replace(/\.$/, '').split(/\s+/);
        const possibleMatches = await User.find({ full_name: { $regex: `^${firstName}\\s+.*\\b${surnameInitial}`, $options: 'i' } }).limit(2);
        if (possibleMatches.length === 1) [student] = possibleMatches;
      }
      if (!student || !['POC', 'Head'].includes(poc.title)) continue;
      const existing = student.organizationMemberships.find((entry) => String(entry.organization) === String(organization._id));
      if (existing) { existing.title = poc.title; existing.canModerate = true; }
      else student.organizationMemberships.push({ organization: organization._id, title: poc.title, canModerate: true });
      await student.save();
    }
  }
  for (const [organizationName, title, date] of showcases) {
    const organization = byName.get(organizationName);
    const eventDate = date ? new Date(`${date}T00:00:00.000Z`) : null;
    await Event.updateOne(
      { organization: organization._id, title, eventDate },
      { $setOnInsert: { organization: organization._id, title, eventDate, status: 'Completed', description: '', createdBy: null } },
      { upsert: true }
    );
  }
  await Event.updateMany({ status: 'Tech_Round' }, { $set: { status: 'Upcoming' } });
  const JoinRequest = require('../models/JoinRequest');
  await JoinRequest.updateMany({ status: 'Tech_Round' }, { $set: { status: 'Interview' } });
  console.log(`Seeded ${organizations.length} Committees & Clubs and ${showcases.length} completed showcase events.`);
  process.exit(0);
}

seed().catch((error) => { console.error('Campus data seeding failed:', error.message); process.exit(1); });
