import Link from "next/link";
import { Role } from "@prisma/client";
import { ModulePage } from "@/components/management/module-ui";
import { requireUser } from "@/lib/auth";
import { getPortfolioSnapshot, getVisibleBookings } from "@/lib/portfolio-data";
import { prisma } from "@/lib/prisma";

function Architecture({ variant=0 }: {variant?:number}) { return <svg className={`overview-architecture architecture-${variant%3}`} viewBox="0 0 420 210" aria-hidden="true"><path d="M0 190H420" className="arch-ground"/><path d="M38 190V84l49-31 48 31v106M151 190V44l56-27 56 27v146M273 190V76l54-34 52 34v114" className="arch-building"/><path d="M51 94h70M51 117h70M51 140h70M51 163h70M166 63h82M166 86h82M166 109h82M166 132h82M166 155h82M288 92h76M288 115h76M288 138h76M288 161h76" className="arch-windows"/><path d="M24 190h346M207 17v173M87 53v137" className="arch-detail"/><path d="M22 82h110M146 41h123M270 74h113" className="arch-gold"/><circle cx="386" cy="178" r="3" className="arch-dot"/></svg> }

export default async function OverviewPage() {
 const user=await requireUser();
 const [portfolio,bookings]=await Promise.all([getPortfolioSnapshot(user),getVisibleBookings(user)]);
 const ids=portfolio.projects.map(p=>p.id);
 const [pending,totalConfirmed]=await Promise.all([
  prisma.discountRequest.count({where:{projectId:{in:ids},status:"PENDING",...(user.role===Role.SALES_REPRESENTATIVE?{requesterId:user.id}:{})}}),
  user.role===Role.SALES_REPRESENTATIVE?Promise.resolve(0):prisma.booking.count({where:{projectId:{in:ids},status:"CONFIRMED"}})
 ]);
 const released=portfolio.projects.reduce((n,p)=>n+p.units.filter(u=>u.releasePhase?.released).length,0);
 const available=portfolio.statusCounts.AVAILABLE;
 const confirmed=bookings.filter(b=>b.status==="CONFIRMED").length;
 const stats=[{label:"Released units",value:released},{label:"Available units",value:available},{label:user.role===Role.SALES_REPRESENTATIVE?"My confirmed bookings":"Confirmed bookings",value:user.role===Role.SALES_REPRESENTATIVE?confirmed:totalConfirmed},{label:"Pending discounts",value:pending}];
 const links=[{label:"Inventory",href:"/inventory"},{label:"Bookings",href:"/bookings"},{label:"Discounts",href:"/discounts"},{label:"Projects",href:"/projects"},{label:"Reports",href:"/reports"},...(user.role===Role.ADMINISTRATOR?[{label:"Manage users",href:"/admin/users"}]:[]),...(user.role===Role.ADMINISTRATOR?[{label:"Release plan",href:"/release-plan"}]:[])];
 return <ModulePage active="Overview" eyebrow="AURUM PROPERTY GROUP" title={`Welcome, ${user.name.split(" ")[0]}`} intro="A considered view of your property portfolio.">
  <section className="aurum-overview-hero"><div><p className="eyebrow">PORTFOLIO OVERVIEW</p><h2>Spaces shaped for living.</h2><p>Explore the latest position across your authorised projects.</p></div><Architecture/></section>
  <section className="aurum-overview-stats">{stats.map((s,i)=><div key={s.label} className={i?"with-divider":""}><strong>{s.value.toLocaleString("en-IN")}</strong><span>{s.label}</span></div>)}</section>
  <section className="aurum-projects"><h2>Project portfolio</h2>{portfolio.projects.map((project,i)=><article key={project.id} className="aurum-project-panel"><span className="project-accent"/><div><p className="eyebrow">{project.location}</p><h3>{project.name}</h3><p>{project.towers.length} towers <i/> {project.unitCount} residences <i/> {project.currentReleasePhase??"No open release"}</p><Link href={`/projects#${project.id}`}>View project ?</Link></div><Architecture variant={i+1}/></article>)}</section>
  <section className="aurum-quick-access"><h2>Quick access</h2><div>{links.map(item=><Link key={item.href} href={item.href}><span>?</span>{item.label}</Link>)}</div></section>
 </ModulePage>;
}
