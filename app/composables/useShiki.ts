import type { BundledLanguage, CodeToHastOptions, HighlighterCore, ShikiTransformer } from 'shiki'

type TransformerOptions = Array<
	| 'ignoreColorizedBrackets'
	| 'ignoreRenderWhitespace'
	| 'ignoreRenderIndentGuides'
>
type ShikiOptions = CodeToHastOptions<BundledLanguage, string>

const plainTextLanguages = new Set(['ansi', 'log', 'text'])

interface ShikiCodeOptions {
	language: string
	transformerOptions?: TransformerOptions
	shikiOptions?: Omit<ShikiOptions, 'lang'>
}

type ShikiHtmlOptions = ShikiCodeOptions & {
	embeddedLanguages?: boolean
}

function getEmbeddedMarkdownLanguages(code: string, language: string) {
	if (language !== 'markdown' && !language.startsWith('md'))
		return []

	// 处理 Markdown 高亮内代码块中的语言
	// 加载 TeX 语言有概率导致 LaTeX 语言高亮炸掉
	const mdLangRegex = /^\s*`{3,}(\S+)/gm
	return [...new Set(
		Array
			.from(code.matchAll(mdLangRegex), match => match[1])
			.filter(lang => lang !== undefined),
	)]
}

function transformerUnwrap(): ShikiTransformer {
	return {
		root: (hast) => {
			const lines = (hast.children[0] as any).children[0].children

			return {
				type: 'root',
				children: lines,
			}
		},
		line(node, line) {
			node.properties['data-line'] = line
		},
	}
}

type ShikiTransformerModules = [
	typeof import('@shikijs/colorized-brackets'),
	typeof import('@shikijs/transformers'),
]

let transformersPromise: Promise<ShikiTransformerModules> | undefined

/** 按需加载 Shiki 转换器，避免未进入视口的代码块把所有转换器打进首屏同步路径 */
function loadTransformerModules(): Promise<ShikiTransformerModules> {
	transformersPromise ??= Promise.all([
		import('@shikijs/colorized-brackets'),
		import('@shikijs/transformers'),
	])
	return transformersPromise
}

async function getTransformers(options: ShikiCodeOptions): Promise<ShikiTransformer[]> {
	const [
		{ transformerColorizedBrackets },
		{
			transformerNotationDiff,
			transformerNotationErrorLevel,
			transformerNotationFocus,
			transformerNotationHighlight,
			transformerNotationWordHighlight,
			transformerRenderIndentGuides,
			transformerRenderWhitespace,
		},
	] = await loadTransformerModules()

	const ignored = new Set(options.transformerOptions)
	const inline = options.shikiOptions?.structure === 'inline'
	const ignoreInvisibleChars = inline || plainTextLanguages.has(options.language)

	return [
		transformerNotationDiff(),
		transformerNotationHighlight(),
		transformerNotationWordHighlight(),
		transformerNotationFocus(),
		transformerNotationErrorLevel(),
		ignored.has('ignoreRenderIndentGuides') || ignoreInvisibleChars ? {} : transformerRenderIndentGuides(),
		ignored.has('ignoreRenderWhitespace') || ignoreInvisibleChars ? {} : transformerRenderWhitespace(),
		ignored.has('ignoreColorizedBrackets') ? {} : transformerColorizedBrackets(),
		inline ? {} : transformerUnwrap(),
	]
}

/** 多个代码块同时进入视口时逐块让出主线程，避免堆叠成长任务拉高 TBT */
let highlightChain: Promise<unknown> = Promise.resolve()

function yieldToMain() {
	return new Promise<void>((resolve) => {
		if (typeof requestIdleCallback === 'function')
			requestIdleCallback(() => resolve(), { timeout: 120 })
		else
			setTimeout(resolve, 0)
	})
}

function enqueueHighlight<T>(task: () => Promise<T>): Promise<T> {
	const run = highlightChain.then(() => yieldToMain()).then(task)
	highlightChain = run.catch(() => undefined)
	return run
}

export default function useShiki() {
	const shikiStore = useShikiStore()
	let shiki: HighlighterCore

	async function getOptions(options: ShikiCodeOptions): Promise<ShikiOptions> {
		// Shiki 未收录的语言会在高亮时抛错，回退为纯文本
		// ansi 是内置特殊语言，不在已加载语法列表中
		const language = options.language === 'ansi' || shiki.getLoadedLanguages().includes(options.language) ? options.language : 'text'

		return {
			...shikiStore.options,
			lang: language,
			transformers: await getTransformers({ ...options, language }),
			...options.shikiOptions,
		}
	}

	async function codeToHtml(code: string, language: string): Promise<string>
	async function codeToHtml(code: string, options: ShikiHtmlOptions): Promise<string>
	async function codeToHtml(code: string, languageOrOptions: string | ShikiHtmlOptions): Promise<string> {
		const options = typeof languageOrOptions === 'string' ? { language: languageOrOptions } : languageOrOptions
		return enqueueHighlight(async () => {
			shiki = await shikiStore.load()
			await shikiStore.loadLang(options.language)

			if (typeof languageOrOptions !== 'string' && languageOrOptions.embeddedLanguages)
				await shikiStore.loadLang(...getEmbeddedMarkdownLanguages(code, options.language))

			return shiki.codeToHtml(code, await getOptions(options))
		})
	}

	async function mountPlain(target: HTMLElement, language: string): Promise<void>
	async function mountPlain(target: HTMLElement, options: ShikiCodeOptions): Promise<void>
	async function mountPlain(target: HTMLElement, languageOrOptions: string | ShikiCodeOptions): Promise<void> {
		const options = typeof languageOrOptions === 'string' ? { language: languageOrOptions } : languageOrOptions
		shiki = await shikiStore.load()
		const { createPlainShiki } = await import('plain-shiki')

		await shikiStore.loadLang(options.language)
		createPlainShiki(shiki).mount(target, await getOptions(options))
	}

	async function mountInline(target: HTMLElement, code: string, options: ShikiCodeOptions): Promise<void> {
		const html = await codeToHtml(code, {
			...options,
			shikiOptions: {
				...options.shikiOptions,
				structure: 'inline',
			},
		})
		if (!target.isConnected)
			return
		target.classList.add('shiki')
		target.insertAdjacentHTML('afterbegin', html)
	}

	return {
		codeToHtml,
		mountInline,
		mountPlain,
	}
}
