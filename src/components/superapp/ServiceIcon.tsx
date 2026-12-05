import React from 'react';
import {
  Bell,
  Bike,
  CloudRain,
  Compass,
  FileCheck2,
  Landmark,
  Map,
  Megaphone,
  PieChart,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Vote,
} from 'lucide-react';
import type { SuperappService } from '../../types/political';

interface ServiceIconProps {
  name: SuperappService['iconName'];
  className?: string;
}

export const ServiceIcon: React.FC<ServiceIconProps> = ({ name, className = 'w-5 h-5' }) => {
  switch (name) {
    case 'vote':
      return <Vote className={className} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'scale':
      return <Scale className={className} aria-hidden="true" />;
    case 'landmark':
      return <Landmark className={className} aria-hidden="true" />;
    case 'pieChart':
      return <PieChart className={className} aria-hidden="true" />;
    case 'fileCheck':
      return <FileCheck2 className={className} aria-hidden="true" />;
    case 'megaphone':
      return <Megaphone className={className} aria-hidden="true" />;
    case 'map':
      return <Map className={className} aria-hidden="true" />;
    case 'cloudRain':
      return <CloudRain className={className} aria-hidden="true" />;
    case 'bell':
      return <Bell className={className} aria-hidden="true" />;
    case 'siren':
      return <ShieldAlert className={className} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} aria-hidden="true" />;
    case 'bike':
      return <Bike className={className} aria-hidden="true" />;
    default:
      return <Vote className={className} aria-hidden="true" />;
  }
};
