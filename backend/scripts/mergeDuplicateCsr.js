require('dotenv').config();
const mongoose = require('mongoose');
const Organization = require('../models/Organization');
const User = require('../models/User');
const JoinRequest = require('../models/JoinRequest');
const Event = require('../models/Event');
const Report = require('../models/Reports');

const statusRank = { Pending: 0, Interview: 1, Voting: 2, Rejected: 3, Approved: 4 };
const idString = (value) => String(value?._id || value || '');

async function mergeDuplicateCsr() {
  await mongoose.connect(process.env.MONGO_URI);
  const legacy = await Organization.findOne({ name: /^CSR$/i }).select('_id name').lean();
  const canonical = await Organization.findOne({ name: /^CSR Committee$/i }).select('_id name').lean();

  if (!legacy) {
    console.log('No legacy CSR organization found; no migration needed.');
    await mongoose.disconnect();
    return;
  }
  if (!canonical) {
    await Organization.updateOne({ _id: legacy._id }, { $set: { name: 'CSR Committee', type: 'Committee' } });
    console.log('Renamed the legacy CSR record to CSR Committee; memberships and applications retain their IDs.');
    await mongoose.disconnect();
    return;
  }
  if (idString(legacy._id) === idString(canonical._id)) return;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const source = await Organization.findById(legacy._id).session(session);
      const target = await Organization.findById(canonical._id).session(session);
      if (!source || !target) throw new Error('One of the CSR organization records disappeared during migration.');

      if (!target.description && source.description) target.description = source.description;
      if ((!target.faculty_coordinator || target.faculty_coordinator === 'To be confirmed') && source.faculty_coordinator) target.faculty_coordinator = source.faculty_coordinator;
      target.convenors = [...new Set([...(target.convenors || []), ...(source.convenors || [])])];
      const pocKey = (poc) => `${poc.name || ''}|${poc.title || ''}|${poc.division || ''}`.toLowerCase();
      const pocs = new Map([...(target.studentPOCs || []), ...(source.studentPOCs || [])].map((poc) => [pocKey(poc), poc]));
      target.studentPOCs = [...pocs.values()];
      const gallery = new Map([...(target.gallery || []), ...(source.gallery || [])].map((photo) => [photo.publicId || photo.url, photo]));
      target.gallery = [...gallery.values()];
      if (!target.coverImage?.url && source.coverImage?.url) target.coverImage = source.coverImage;
      if (!target.student_head && source.student_head) target.student_head = source.student_head;
      await target.save({ session });

      const users = await User.find({ $or: [
        { joined_committee: source._id },
        { joined_clubs: source._id },
        { 'organizationMemberships.organization': source._id },
      ] }).session(session);

      for (const user of users) {
        if (idString(user.joined_committee) === idString(source._id)) user.joined_committee = target._id;
        if ((user.joined_clubs || []).some((clubId) => idString(clubId) === idString(source._id))) {
          if (target.type !== 'Club' && user.joined_committee && idString(user.joined_committee) !== idString(target._id)) {
            throw new Error(`CSR club membership for user ${user._id} conflicts with their existing committee membership.`);
          }
          user.joined_clubs = target.type === 'Club'
            ? [...new Map(user.joined_clubs.map((clubId) => [idString(clubId) === idString(source._id) ? idString(target._id) : idString(clubId), idString(clubId) === idString(source._id) ? target._id : clubId])).values()]
            : user.joined_clubs.filter((clubId) => idString(clubId) !== idString(source._id));
          if (target.type === 'Committee' && !user.joined_committee) user.joined_committee = target._id;
        }

        const memberships = user.organizationMemberships || [];
        const sourceMemberships = memberships.filter((item) => idString(item.organization) === idString(source._id));
        const targetMemberships = memberships.filter((item) => idString(item.organization) === idString(target._id));
        const otherMemberships = memberships.filter((item) => ![idString(source._id), idString(target._id)].includes(idString(item.organization)));
        if (sourceMemberships.length || targetMemberships.length) {
          const all = [...targetMemberships, ...sourceMemberships];
          const titles = [...new Set(all.map((item) => item.title).filter((title) => title && title !== 'Member'))];
          otherMemberships.push({ organization: target._id, title: titles.join(' / ') || 'Member', canModerate: all.some((item) => item.canModerate) });
        }
        user.organizationMemberships = otherMemberships;
        await user.save({ session });
      }

      if (source.student_head && idString(source.student_head) !== idString(target.student_head)) {
        const head = await User.findById(source.student_head).session(session);
        if (head && !(head.organizationMemberships || []).some((item) => idString(item.organization) === idString(target._id) && item.canModerate)) {
          head.organizationMemberships.push({ organization: target._id, title: 'Head', canModerate: true });
          await head.save({ session });
        }
      }

      const sourceApplications = await JoinRequest.find({ organization: source._id }).session(session);
      for (const application of sourceApplications) {
        const duplicate = await JoinRequest.findOne({ user: application.user, organization: target._id }).session(session);
        if (!duplicate) {
          application.organization = target._id;
          await application.save({ session });
          continue;
        }
        if ((statusRank[application.status] ?? -1) > (statusRank[duplicate.status] ?? -1)) duplicate.status = application.status;
        const remarks = [...new Set([duplicate.remarks, application.remarks].filter(Boolean))].join('\n[Merged legacy CSR application]\n');
        duplicate.remarks = remarks.slice(0, 1000);
        await duplicate.save({ session });
        await application.deleteOne({ session });
      }

      const sourceEvents = await Event.find({ organization: source._id }).session(session);
      for (const event of sourceEvents) {
        const duplicate = await Event.findOne({ _id: { $ne: event._id }, organization: target._id, title: event.title, eventDate: event.eventDate }).session(session);
        if (!duplicate) {
          event.organization = target._id;
          await event.save({ session });
          continue;
        }
        const rsvps = new Map([...(duplicate.rsvps || []), ...(event.rsvps || [])].map((rsvp) => [idString(rsvp.user), rsvp]));
        duplicate.rsvps = [...rsvps.values()];
        const photos = new Map([...(duplicate.gallery || []), ...(event.gallery || [])].map((photo) => [photo.publicId || photo.url, photo]));
        duplicate.gallery = [...photos.values()];
        if (!duplicate.banner?.url && event.banner?.url) duplicate.banner = event.banner;
        if (!duplicate.description && event.description) duplicate.description = event.description;
        if (event.status === 'Completed') duplicate.status = 'Completed';
        await duplicate.save({ session });
        await event.deleteOne({ session });
      }

      await Report.updateMany({ organization: source._id }, { $set: { organization: target._id } }, { session });
      await Organization.deleteOne({ _id: source._id }, { session });
    });
    console.log('Merged legacy CSR memberships, applications, events, reports, POC metadata, and media into CSR Committee; removed the duplicate.');
  } finally {
    await session.endSession();
    await mongoose.disconnect();
  }
}

mergeDuplicateCsr().catch((error) => { console.error('CSR migration failed:', error.message); process.exit(1); });
