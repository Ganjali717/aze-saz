import type { ComponentProps } from 'react';
import { Icon } from '../../components/ui/Icon';
import { FileText, Image, Languages, Menu, MessageSquare, PanelLeft, PanelsTopLeft, Search, Settings, SquareKanban, Users } from '../../components/ui/icons';
import type { IconName } from './sections';

const OF: Record<IconName, ComponentProps<typeof Icon>['of']> = {
  board: SquareKanban,
  items: FileText,
  media: Image,
  site: PanelsTopLeft,
  inbox: MessageSquare,
  team: Users,
  translate: Languages,
  settings: Settings,
  search: Search,
  menu: Menu,
  fold: PanelLeft,
};

/** The icon of a section of the office. */
export const CmsIcon = ({ name }: { name: IconName }) => <Icon of={OF[name]} className="cms-icon" />;
