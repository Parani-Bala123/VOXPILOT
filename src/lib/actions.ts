import { supabase, supabaseKey, supabaseUrl } from './supabase';
import type {
  ActionRequest,
  AppUser,
  CommandType,
  DeviceCommand,
  Domain,
  IssueCategory,
  IssueSeverity,
} from './types';
import { logActivity } from './activity';

function enqueueUrl() {
  return `${supabaseUrl}/functions/v1/enqueue-command`;
}

function functionHeaders(includeContentType = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeContentType) headers['Content-Type'] = 'application/json';
  if (supabaseKey) {
    headers.apikey = supabaseKey;
    headers.Authorization = `Bearer ${supabaseKey}`;
  }
  return headers;
}

async function enqueueCommand(deviceId: string, commandType: CommandType, requestedBy: string | null) {
  const response = await fetch(enqueueUrl(), {
    method: 'POST',
    headers: functionHeaders(true),
    body: JSON.stringify({ device_id: deviceId, command_type: commandType, requested_by: requestedBy }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `Command request failed (${response.status})`);
  }
  if (!body?.command?.id) throw new Error('Unexpected response from command service');
  return body.command as DeviceCommand;
}

export async function fetchDeviceCommands(deviceId: string, limit = 15): Promise<DeviceCommand[]> {
  const url = `${enqueueUrl()}?device_id=${encodeURIComponent(deviceId)}&limit=${limit}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: functionHeaders(false),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `Could not fetch device commands (${response.status})`);
  }
  return Array.isArray(body?.commands) ? (body.commands as DeviceCommand[]) : [];
}

export async function raiseEmergencyAlert(
  user: AppUser,
  location: string,
  message: string,
): Promise<void> {
  const cleanLocation = location.trim() || 'Unspecified';
  const cleanMessage = message.trim() || 'Emergency help requested';
  const { error } = await supabase.from('emergency_alerts').insert({
    user_id: user.id,
    user_name: user.name,
    location: cleanLocation,
    message: cleanMessage,
  });
  if (error) throw new Error(error.message);
  await logActivity(user.name, 'Emergency alert raised', `${cleanMessage} (${cleanLocation})`);
}

export async function reportIssue(
  user: AppUser,
  args: { category: IssueCategory; domain: Domain; description: string; severity: IssueSeverity },
): Promise<void> {
  const description = args.description.trim();
  if (!description) throw new Error('Please describe the issue before submitting.');
  const { error } = await supabase.from('issue_reports').insert({
    user_id: user.id,
    user_name: user.name,
    category: args.category,
    domain: args.domain,
    description,
    severity: args.severity,
  });
  if (error) throw new Error(error.message);
  await logActivity(user.name, 'Issue reported', `${args.category.replace('_', ' ')} — ${description.slice(0, 60)}`);
}

export async function sendVolumeCommand(
  user: AppUser,
  commandType: CommandType,
  deviceId: string,
): Promise<DeviceCommand> {
  const command = await enqueueCommand(deviceId, commandType, user.id);
  await logActivity(user.name, `Device command: ${commandType}`, `Sent to ${deviceId}`);
  return command;
}

export async function createTask(
  creator: AppUser,
  args: { title: string; description: string; domain: Domain; assignedTo: string; assigneeName?: string },
): Promise<void> {
  const title = args.title.trim();
  if (!title) throw new Error('Task title is required.');
  const { error } = await supabase.from('tasks').insert({
    title,
    description: args.description.trim(),
    domain: args.domain,
    assigned_to: args.assignedTo,
    created_by: creator.id,
  });
  if (error) throw new Error(error.message);
  const detail = args.assigneeName ? `${title} -> ${args.assigneeName}` : title;
  await logActivity(creator.name, 'Task assigned', detail);
}

export async function updateTaskStatus(
  taskId: string,
  status: 'pending' | 'in_progress' | 'completed',
  actorName?: string,
  taskTitle?: string,
) {
  const { error } = await supabase
    .from('tasks')
    .update({ status, completed_at: status === 'completed' ? new Date().toISOString() : null })
    .eq('id', taskId);
  if (error) throw new Error(error.message);
  if (actorName) {
    await logActivity(actorName, `Task ${status.replace('_', ' ')}`, taskTitle ?? '');
  }
}

export async function updateAlertStatus(
  alertId: string,
  status: 'acknowledged' | 'resolved',
  actorName?: string,
  userName?: string,
) {
  const updatePayload: { status: 'acknowledged' | 'resolved'; acknowledged_at?: string } = { status };
  if (status === 'acknowledged') {
    updatePayload.acknowledged_at = new Date().toISOString();
  }
  const { error } = await supabase
    .from('emergency_alerts')
    .update(updatePayload)
    .eq('id', alertId);
  if (error) throw new Error(error.message);
  if (actorName) {
    await logActivity(actorName, `Alert ${status}`, userName ? `For ${userName}` : '');
  }
}

export async function updateIssueStatus(
  issueId: string,
  status: 'open' | 'investigating' | 'resolved',
  actorName?: string,
  summary?: string,
) {
  const { error } = await supabase.from('issue_reports').update({ status }).eq('id', issueId);
  if (error) throw new Error(error.message);
  if (actorName) {
    await logActivity(actorName, `Issue marked ${status}`, summary ?? '');
  }
}

export async function createActionRequest(
  child: AppUser,
  action: ActionRequest['action'],
  reason: string,
) {
  const { error } = await supabase.from('action_requests').insert({
    child_id: child.id,
    child_name: child.name,
    action,
    reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
  await logActivity(child.name, 'Action requested', action.replace(/_/g, ' '));
}

export async function decideActionRequest(
  requestId: string,
  status: 'approved' | 'denied',
  actorName?: string,
  detail?: string,
) {
  const { error } = await supabase
    .from('action_requests')
    .update({ status, decided_at: new Date().toISOString() })
    .eq('id', requestId);
  if (error) throw new Error(error.message);
  if (actorName) {
    await logActivity(actorName, `Request ${status}`, detail ?? '');
  }
}
