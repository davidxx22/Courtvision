import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
export const metadata: Metadata={
 title:'Courtvision | NBA Game Analyzer',
 description:'NBA schedules, matchup forecasts, player projections and results in Philippine time.',
 applicationName:'Courtvision',
 appleWebApp:{ capable:true, statusBarStyle:'black-translucent', title:'Courtvision' },
 icons:{icon:'/icon-192.png',apple:'/icon-192.png'},
};
export const viewport: Viewport={themeColor:'#000000',colorScheme:'dark',viewportFit:'cover'};
export default function Layout({children}: { children: ReactNode }) {
 return <html lang="en"><body>{children}</body></html>;
}
