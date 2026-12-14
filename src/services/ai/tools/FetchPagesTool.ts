import { ITool, ToolContext, ToolDefinition, ToolOption, ToolPlatform } from './ITool';
import { PluginRegistry } from '../../plugins/PluginRegistry';
import { SearchBridge, PageImage } from '../../search/SearchBridge';
import { SYSTEM_PROMPTS } from '../../../../constants/prompts';

const MAX_CONTENT_LENGTH = 4000;
const SUMMARIZE_THRESHOLD = 8000;
const MAX_FOCUS_LENGTH = 800;

//escape brackets for markdown image
function imageMarkdown(img: PageImage): string {
  const alt = (img.alt || 'image').replace(/[[\]]/g, '');
  const url = img.src.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `- ![${alt}](${url})`;
}

//keeps the model off local and private hosts
function isBlockedUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw.trim())) return true;
  let host: string;
  try {
    host = new URL(raw.trim()).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  } catch {
    return true;
  }
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (host.includes(':')) {
    //mapped v4 hides a private address
    return host === '::' || host === '::1' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || host.startsWith('::ffff:');
  }
  return false;
}

export class FetchPagesTool implements ITool {
  displayName = 'Fetch Pages';
  displayDescription = 'Allow the assistant to read the full content of web pages from search results.';
  enabledByDefault = true;
  //web excluded because of cors
  platforms: ToolPlatform[] = ['ios', 'android', 'desktop'];

  options: ToolOption[] = [
    { id: 'focus', label: 'settings.tools.fetchPages.focus', help: 'settings.tools.fetchPages.focusHelp', default: false },
    { id: 'summarize', label: 'settings.tools.fetchPages.summarize', help: 'settings.tools.fetchPages.summarizeHelp', default: false },
  ];

  private isOn(id: string): boolean {
    return PluginRegistry.isEnabled('option', `fetch_pages.${id}`, false);
  }

  //schema follows the enabled options
  get definition(): ToolDefinition {
    const focusOn = this.isOn('focus');
    const summarizeOn = this.isOn('summarize');
    const properties: ToolDefinition['function']['parameters']['properties'] = {
      urls: {
        type: 'array',
        items: { type: 'string' },
        description: 'An array of URLs to fetch. Maximum 2 URLs.',
      },
    };
    if (focusOn) {
      properties.focus = {
        type: 'string',
        description: 'What to extract from the pages, e.g. "price and release date" or "the benchmark chart values". Omit to get the page text.',
      };
    }
    //paging replaces summaries
    if (!summarizeOn) {
      properties.part = {
        type: 'integer',
        description: 'Part of the page to read, starting at 1. Long pages are cut in parts: ask for the next part only when the information you need is missing.',
      };
    }
    return {
      type: 'function',
      function: {
        name: 'fetch_pages',
        description: `Fetch the content of up to 2 web pages. Use after web_search to read the sources you selected.${focusOn ? ' Pass focus when you only need specific details.' : ''}`,
        parameters: { type: 'object', properties, required: ['urls'] },
      },
    };
  }

  async execute(args: Record<string, any>, { summarize, recordSource }: ToolContext = {}): Promise<string> {
    const urls = args.urls;
    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return 'Error: missing or invalid urls parameter.';
    }

    //focus keeps the summary on point
    const focus = this.isOn('focus') && typeof args.focus === 'string' ? args.focus.trim().slice(0, MAX_FOCUS_LENGTH) : '';
    const summarizeOn = this.isOn('summarize');
    const part = Math.max(1, Math.floor(Number(args.part)) || 1);

    const requested = urls.slice(0, 2); //max 2 urls
    const targetUrls = requested.filter(u => !isBlockedUrl(u));
    const blocked = requested
      .filter(u => isBlockedUrl(u))
      .map(u => ({ url: String(u), content: 'Failed to fetch: this URL is not allowed.' }));

    try {
      let results: any[] = [];
      if (targetUrls.length > 0) {
        results = await SearchBridge.fetchPages(targetUrls);
      }
      results = [...results, ...blocked];

      //failures are prefixed this way
      if (results.every(r => r.content?.startsWith('Failed to'))) {
        throw new Error(results.map(r => `${r.url}: ${r.content}`).join('; ') || 'no page content could be extracted');
      }

      for (const r of results) {
        if (r.url && (r.title || r.favicon)) {
          recordSource?.({ url: r.url, title: r.title, favicon: r.favicon });
        }
      }

      //summarize when long or focused
      const prompt = focus ? `${SYSTEM_PROMPTS.SEARCH_EXTRACT}\n\n# Focus\n\n${focus}` : undefined;
      const formatted = await Promise.all(
        results.map(async (r) => {
          let content = r.content || 'No content extracted.';

          //never summarize an error string
          const failed = content.startsWith('Failed to');

          let partNote = '';
          if (!failed && summarize && (focus || (summarizeOn && content.length > SUMMARIZE_THRESHOLD))) {
            try {
              content = await summarize(content, prompt);
            } catch {
              content = content.substring(0, MAX_CONTENT_LENGTH) + '...';
            }
          } else if (!failed && content.length > MAX_CONTENT_LENGTH) {
            //long pages come in parts
            const total = Math.ceil(content.length / MAX_CONTENT_LENGTH);
            const current = Math.min(part, total);
            content = content.substring((current - 1) * MAX_CONTENT_LENGTH, current * MAX_CONTENT_LENGTH);
            partNote = current < total
              ? `Part ${current} of ${total}. If information is missing, call fetch_pages again with part ${current + 1}.\n\n`
              : `Part ${current} of ${total}, the last one.\n\n`;
          }

          const images = r.images ?? [];
          const imageBlock = images.length
            ? `\n\nImages on this page (copy a line as is to show it):\n${images.map(imageMarkdown).join('\n')}`
            : '';

          return `### Page Content: ${r.url}\n\n${content}${imageBlock}`;
        })
      );

      return `${focus ? `Extracted from pages (focus: "${focus}"):` : 'Fetched page contents:'}\n\n${formatted.join('\n\n---\n\n')}`;
    } catch (e: any) {
      console.error('[FetchPagesTool] error:', e?.message || e);
      throw new Error(`fetch failed: ${e?.message || e}`);
    }
  }
}
