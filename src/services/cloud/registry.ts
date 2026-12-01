import type { ComponentType } from 'react';
import googleDriveIcon from '../../../assets/icons/googledrive.svg';
import nextcloudIcon from '../../../assets/icons/nextcloud.svg';
import type { IconSource } from '../../components/ui/AppIcon';
import NextcloudSetup from '../../components/features/NextcloudSetup';
import { CloudProvider } from './CloudProvider';
import { GoogleDriveProvider } from './GoogleDriveProvider';
import { NextcloudProvider } from './NextcloudProvider';


export interface CloudProviderDefinition {
  id: string;
  label: string;
  icon: IconSource;
  create: () => CloudProvider;
  SetupComponent?: ComponentType<{ onDone: () => void }>;
}

export const CLOUD_PROVIDERS: CloudProviderDefinition[] = [
  { id: 'google_drive', label: 'Google Drive', icon: googleDriveIcon, create: () => new GoogleDriveProvider() },
  { id: 'nextcloud', label: 'Nextcloud', icon: nextcloudIcon, create: () => new NextcloudProvider(), SetupComponent: NextcloudSetup },
];

export function getCloudProviderDefinition(id: string): CloudProviderDefinition | undefined {
  return CLOUD_PROVIDERS.find(def => def.id === id);
}
