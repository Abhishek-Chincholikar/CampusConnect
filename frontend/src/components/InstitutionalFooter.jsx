import { Link } from 'react-router-dom';

function InstitutionalFooter({ className = '', role = 'Student' }) {
  const links = [
    { label: 'About SIESCOMS', href: 'https://www.siescoms.edu.in/about_us', external: true },
    { label: 'Committees & Clubs', to: role === 'Admin' ? '/admin/organizations' : role === 'Faculty' ? '/faculty' : '/#committees' },
    { label: 'Upcoming Events', to: '/events' },
    { label: 'Student Governance Policy', href: 'https://www.siescoms.edu.in/ugc-public-self-disclosure', external: true },
  ];
  return <footer className={`border-t border-slate-200 bg-institute-navy text-slate-300 ${className}`}>
    <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-7 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
      <div>
        <p className="font-semibold text-white">CampusConnect · SIESCOMS</p>
        <p className="mt-1 text-xs text-slate-400">© {new Date().getFullYear()} The South Indian Education Society</p>
        <a href="https://www.siescoms.edu.in/contact-us" target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-slate-400 hover:text-white">Contact SIESCOMS · sies@siescoms.edu</a>
      </div>
      <nav aria-label="Institutional links" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {links.map((link) => link.external
          ? <a key={link.label} href={link.href} target="_blank" rel="noreferrer" className="hover:text-white">{link.label}</a>
          : <Link key={link.label} to={link.to} className="hover:text-white">{link.label}</Link>)}
      </nav>
    </div>
  </footer>;
}

export default InstitutionalFooter;
