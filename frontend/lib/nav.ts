// ═══════════════════════════════════════════════
// AgroVolt OS — navigation grouped by the four loops, filtered by role.
// One source for the desktop sidebar and the mobile bottom bar.
// ═══════════════════════════════════════════════
import type { LucideIcon } from 'lucide-react';
import {
    LayoutDashboard, Wheat, Zap, BarChart3, Leaf, ScanLine, IndianRupee, FileText, Landmark, Settings, Radar, Building2,
    Calculator, FolderLock, Aperture, Scale, Wrench, Layers, Receipt, Factory, GraduationCap, Handshake, ShieldCheck, Briefcase, Store, Plug, CloudLightning, Stamp,
} from 'lucide-react';

export type Role = 'farmer' | 'epc' | 'fpo' | 'csc' | 'msme' | 'technician' | 'insurer' | 'admin';

export interface NavItem {
    href: string;
    icon: LucideIcon;
    label: string;      // i18n key
    short?: string;     // i18n key for the bottom bar
    roles?: Role[];     // omitted = everyone
}
export interface NavGroup { id: string; label: string; items: NavItem[] }

const FARM: Role[] = ['farmer', 'admin'];
const PARTNER: Role[] = ['epc', 'fpo', 'csc', 'insurer', 'admin'];
const GROWERS: Role[] = ['farmer', 'fpo', 'csc', 'admin'];

export const NAV: NavGroup[] = [
    {
        id: 'today', label: 'navg.today', items: [
            { href: '/dashboard', icon: LayoutDashboard, label: 'nav.dashboard', short: 'nav.home', roles: FARM },
            { href: '/udyog', icon: Factory, label: 'nav.udyog', short: 'nav.home', roles: ['msme'] },
            { href: '/kaushal', icon: GraduationCap, label: 'nav.kaushal', short: 'nav.home', roles: ['technician'] },
            { href: '/partner', icon: Building2, label: 'nav.partner', short: 'nav.home', roles: PARTNER },
            { href: '/programme', icon: Layers, label: 'nav.programme', short: 'nav.programmeShort', roles: ['fpo', 'csc', 'epc', 'insurer', 'admin'] },
        ],
    },
    {
        id: 'power', label: 'navg.power', items: [
            { href: '/feasibility', icon: Calculator, label: 'nav.feasibility', short: 'nav.feasibilityShort', roles: [...GROWERS, 'epc'] },
            { href: '/solar', icon: Zap, label: 'nav.solar', short: 'nav.solarShort', roles: FARM },
            { href: '/crops', icon: Wheat, label: 'nav.crops', short: 'nav.cropsShort', roles: FARM },
            { href: '/carbon', icon: Leaf, label: 'nav.carbon', short: 'nav.carbonShort', roles: [...FARM, 'fpo'] },
            { href: '/energy', icon: Plug, label: 'nav.energy', short: 'nav.energyShort', roles: ['farmer', 'msme', 'fpo', 'csc', 'admin'] },
            { href: '/tenancy', icon: Handshake, label: 'nav.tenancy', short: 'nav.tenancyShort', roles: ['farmer', 'admin'] },
            { href: '/climate', icon: CloudLightning, label: 'nav.climate', short: 'nav.climateShort', roles: FARM },
            { href: '/profit', icon: IndianRupee, label: 'nav.profit', short: 'nav.profitShort', roles: FARM },
            { href: '/reports', icon: FileText, label: 'nav.reports', short: 'nav.reportsShort', roles: FARM },
            { href: '/subsidies', icon: Landmark, label: 'nav.subsidies', roles: FARM },
        ],
    },
    {
        id: 'lens', label: 'navg.lens', items: [
            { href: '/lens', icon: Aperture, label: 'nav.lens', short: 'nav.lensShort', roles: [...GROWERS, 'msme', 'epc', 'technician'] },
            { href: '/scan', icon: ScanLine, label: 'nav.scan', short: 'nav.scanShort', roles: [...GROWERS, 'epc', 'technician'] },
        ],
    },
    {
        id: 'sell', label: 'navg.sell', items: [
            { href: '/mandi', icon: Scale, label: 'nav.mandi', short: 'nav.mandiShort', roles: [...GROWERS, 'epc'] },
            { href: '/market', icon: BarChart3, label: 'nav.market', short: 'nav.marketShort', roles: GROWERS },
        ],
    },
    {
        id: 'comply', label: 'navg.comply', items: [
            { href: '/documents', icon: FolderLock, label: 'nav.documents', short: 'nav.documentsShort' },
            { href: '/passport', icon: Stamp, label: 'nav.passport', short: 'nav.passportShort', roles: ['farmer', 'msme', 'fpo', 'admin'] },
            { href: '/udyog/qc', icon: ScanLine, label: 'nav.qc', short: 'nav.qcShort', roles: ['msme', 'fpo', 'admin'] },
            { href: '/udyog/invoices', icon: Receipt, label: 'nav.invoices', short: 'nav.invoicesShort', roles: ['msme', 'fpo', 'admin'] },
        ],
    },
    {
        id: 'earn', label: 'navg.earn', items: [
            { href: '/kaushal/book', icon: Wrench, label: 'nav.book', short: 'nav.bookShort', roles: ['farmer', 'msme', 'fpo', 'csc', 'epc', 'admin'] },
            { href: '/hire', icon: Briefcase, label: 'nav.hire', short: 'nav.hireShort', roles: ['msme', 'epc', 'fpo', 'csc', 'admin'] },
        ],
    },
    {
        id: 'community', label: 'navg.community', items: [
            { href: '/district', icon: Radar, label: 'nav.district', short: 'nav.districtShort', roles: [...GROWERS, 'epc'] },
            { href: '/settings', icon: Settings, label: 'nav.settings' },
        ],
    },
];


export function navFor(role: string | undefined): NavGroup[] {
    const r = (role || 'farmer') as Role;
    return NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(r)) })).filter((g) => g.items.length);
}

/** Home route for a role. */
export function homeFor(role: string | undefined): string {
    if (role === 'msme') return '/udyog';
    if (role === 'technician') return '/kaushal';
    if (role === 'epc' || role === 'fpo' || role === 'csc') return '/partner';
    if (role === 'insurer') return '/programme';
    return '/dashboard';
}

/** Five most-used destinations per role for the mobile bottom bar (centre = Lens). */
export function primaryFor(role: string | undefined): string[] {
    switch (role) {
        case 'msme': return ['/udyog', '/udyog/invoices', '/lens', '/udyog/qc'];
        case 'technician': return ['/kaushal', '/documents', '/lens', '/settings'];
        case 'epc': case 'fpo': case 'csc': return ['/partner', '/programme', '/lens', '/mandi'];
        case 'insurer': return ['/programme', '/partner', '/documents', '/settings'];
        default: return ['/dashboard', '/feasibility', '/lens', '/mandi'];
    }
}
