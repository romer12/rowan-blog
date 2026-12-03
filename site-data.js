// 站点唯一数据源，由 build-site.mjs 在构建期读取并渲染成 site/ 静态页。
// 从原 script.js（动态 SPA 版）抽出，旧运行时逻辑已废弃。

export const STATIC_DATA = {
    // 文章正文在 posts/<slug>.md，构建时由 build-site.mjs 的 loadPosts() 扫描（文件名即 slug）。
    // 这里留空数组，仅在 posts/ 目录不存在时作为兜底。
    posts: [],
    tags: [
        { name: '前端', slug: 'frontend' },
        { name: '后端', slug: 'backend' },
        { name: 'Vue', slug: 'vue' },
        { name: 'CSS', slug: 'css' },
        { name: 'JavaScript', slug: 'javascript' },
        { name: '基础', slug: 'basic' },
        { name: '随笔', slug: 'essay' },
        { name: 'Markdown', slug: 'markdown' },
        { name: '工程化', slug: 'engineering' },
        { name: '最佳实践', slug: 'best-practice' },
        { name: '浏览器', slug: 'browser' },
        { name: '性能优化', slug: 'performance' },
        { name: 'GO', slug: 'GO' },
        { name: '安全', slug: 'security' },
    ],
    links: [
        { name: 'Nuxt', url: 'https://vuejs.org', description: '免费且开源的前端框架，支持服务端渲染', colors: ['#42B883', '#35495E'] },
        { name: 'MDN', url: 'https://developer.mozilla.org', description: 'Web 技术文档', colors: ['#000000', '#4B5563'] },
        { name: 'GIN', url: 'https://gin-gonic.com/zh-cn/docs/', description: 'Go 编写的高性能 HTTP Web 框架', colors: ['#E534A6', '#7C3AED'] }
    ],
    comments: {
        'hello-blog-me': [
            {
                authorName: '洛阳', content: '这篇文章写得非常详细，对我学习 JWT 帮助很大！',
                createdAt: '2026-11-25T11:10:00', likes: 15,
                replies: [{
                    authorName: '张三', content: '同意！特别是中间件那部分讲得很清楚',
                    createdAt: '2026-11-25T12:10:00', likes: 5,
                    replies: [{
                        authorName: '王兴阳', content: '是的，这个作者讲得特别细，看了之后很多知识点都通透了',
                        createdAt: '2026-11-25T12:20:00', likes: 5, replies: []
                    }]
                }]
            },
            { authorName: '小陈', content: '结构清晰，读起来很舒服！', createdAt: '2026-11-24T18:00:00', likes: 8, replies: [] },
            { authorName: '阿杰', content: '期待代码高亮功能上线。', createdAt: '2026-11-23T09:30:00', likes: 3, replies: [] }
        ],
        'vue3-composition-api': [
            { authorName: '阿杰', content: 'composable 这块讲得很实用。', createdAt: '2026-11-16T10:00:00', likes: 6, replies: [] }
        ]
    },
    messages: [
        { authorName: '小陈', content: '第一篇很赞，收藏了！', createdAt: '2026-11-21' },
        { authorName: 'Lily', content: '路过留个脚印 👋', createdAt: '2026-11-23' }
    ],
    aboutMe: [
        '## 关于我',
        '',
        '我是 **Rowan**，不知名后端CV程序员，用过PHP（真的只是用过），现在研究GO',
        '',
        '这里记录我在技术学习中的思考、踩过的坑，以及一些工具使用心得。',
        ''
    ].join('\n'),

    // Twikoo 评论：读者只填昵称 + 邮箱（网址选填）即可评论，不用注册任何账号。
    // envId 填上才启用；留空则沿用上面的 comments 假数据，渲染原来的静态评论区。
    // 部署云函数与 envId 取值步骤见 GITHUB-PAGES.md「5. 接入 Twikoo 评论」。
    twikoo: {
        envId: 'https://stryker.ccwu.cc',                  // Vercel 环境填完整地址，含协议，如 'https://twikoo.example.com'
        lang: 'zh-CN'  // 评论区语言
    }
};
