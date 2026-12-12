/**
 * pnpm probe:lighthouse https://站点地址
 * 用同一版 Lighthouse 串行测五轮。每次独立启动 Chrome，原始报告保存在系统临时目录。
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const origin = new URL(process.argv[2])
const dir = mkdtempSync(join(tmpdir(), 'mx-lighthouse-'))
console.info('报告目录', dir)
const results = {}
for (let round = 1; round <= 5; round++) {
	for (const device of ['mobile', 'desktop']) {
		for (const path of ['/posts/demo/mx-clarity-showcase', '/']) {
			const url = new URL(path, origin).href
			const name = `${device}-${path === '/' ? 'home' : 'showcase'}`
			const report = join(dir, `${name}-${round}.json`)
			execFileSync('lighthouse', [
				url,
				...device === 'desktop' ? ['--preset=desktop'] : [],
				'--chrome-flags=--headless=new',
				'--output=json',
				`--output-path=${report}`,
				'--quiet',
			], { stdio: 'inherit' })
			const { categories, audits, finalDisplayedUrl, runtimeError, runWarnings } = JSON.parse(readFileSync(report, 'utf8'))
			if (runtimeError || finalDisplayedUrl !== url || audits['http-status-code'].score !== 1)
				throw new Error(`检查 ${url} 失败，实际页面 ${finalDisplayedUrl}，详见 ${report}`)
			if (runWarnings.length)
				console.warn(runWarnings)
			const scores = Object.fromEntries(Object.entries(categories).map(([id, data]) => [id, Math.round(data.score * 100)]))
			console.info(round, name, scores)
			const runs = results[name] ??= []
			runs.push(scores.performance)
		}
	}
}
for (const [name, runs] of Object.entries(results))
	console.info(name, '性能中位数', runs.toSorted((a, b) => a - b)[2], '最低', Math.min(...runs))
