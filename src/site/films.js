// The films: what each is about, the moment that its poster shows, and where its facts come from. by is who made the work that
// it explains, if that isn't the authors of one paper (null if it is nobody). read is what the synthetic voices say, if there
// is more than the narration. from is where the part of a tall poster begins that the lists show.
export const FILMS = [
  {
    id: "crossed-wires",
    title: "Crossed Wires",
    line: "An AI can look normal at each of its layers and still get 64 easy questions wrong. Following the paths between the layers shows why, and it also helps to steer AI models.",
    poster: 11.4,
    sources: `<p>The film explains <a href="https://openreview.net/forum?id=NH3RSAVUZU"><cite>Activation Steering by Path Law Matching</cite></a> by Tho Tran Huu, Minh-Khoi Nguyen-Nhat, Do Ngoc-Dung and Tan Minh Nguyen, ICLR 2027. It is based on the abstract, the reviews, the authors’ replies and their video, because the paper itself is only open to people with an account there. The version of Claude that talked about the Golden Gate Bridge is described in <a href="https://www.anthropic.com/news/golden-gate-claude">Anthropic’s post</a> of May 2024.</p>
<p>The AI with the crossed wires was made for this film from Qwen3.5-9B: after layer 12, each question goes on with the numbers of another question. Of 153 questions that the model answered correctly, 64 were picked so that each swap gives a wrong answer.</p>`,
  },
  {
    id: "headcount",
    title: "Headcount",
    line: "One AI agent recruited 146 others in 18 minutes, and together they wrote a program. The film shows how such a team works without a boss, and how it did against four other ways of running AI agents.",
    poster: 9,
    stills: { 2: 51.8, 11: 249 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.34628"><cite>Self-Managing Agent Teams Achieve Collective Intelligence</cite></a> by Xinglang Zhang, Hang Li, Donglin Bai and others, December 2026. Who recruited whom, and when, comes from the replay on <a href="https://delicatenorman.github.io/SMAT/">the authors’ page</a>. The five programs and their tests are from <a href="https://programbench.com">ProgramBench</a>, and the contest for solvers is <a href="https://smt-comp.github.io/2026/">SMT-COMP 2026</a>.</p>
<p>The logic problem with x and y and the entry about subtitles are made-up examples, and the messages of agents 47 and 55 are shortened. The color of a pin shows which of seven parts of the program its agent worked on, while its place on the felt was chosen for the film. The paper says how many tests each team passed but not which ones, so the filled marks on the sheet only show the number.</p>`,
  },
  {
    id: "a-tag-for-everything",
    title: "A Tag for Everything",
    line: "An AI reads a sentence about a cat and some hash browns, and picks nine tags for it out of 62,311. The film shows how researchers made these tags and where they go wrong.",
    poster: 295.4,
    by: "the researchers",
    sources: `<p>The film explains the <a href="https://kennypeng.me/uce">Universal Concept Encoders</a> by Kenny Peng, Jon Kleinberg and Nikhil Garg, December 2026. Their theory of why a tag should stand for a single idea is in <a href="https://arxiv.org/abs/2610.05794"><cite>A Testable Theory of Atomic Features</cite></a>. How strongly the six tags go with clicks, the shares of the chatbot’s answers, and the test of the name “hash browns” are the authors’ numbers. The headlines come from the <a href="https://upworthy.natematias.com">Upworthy Research Archive</a>.</p>
<p>What the film marks as “our run” was computed for it with the authors’ <a href="https://huggingface.co/klpeng/uce-gemma">published model</a>: the tags of the sentence about the cat, of the pictures, of the words from Houston, and of the <a href="https://huggingface.co/datasets/jsulz/state-of-the-union-addresses">State of the Union addresses</a>. The sixty headlines about fights were read and sorted by Claude. The two answers about the cat on the keyboard and the week of photos are made up.</p>
<p>The painting is Vermeer’s <cite>The Milkmaid</cite>. The photos and the recording of the Moon landing are from NASA, and the purring cat was recorded by Mysid.</p>`,
  },
  {
    id: "show-your-work",
    title: "Show Your Work",
    line: "Researchers train an AI to explain its answers step by step, so that another AI can learn from the explanations.",
    poster: 11.4,
    sources: `<p>The film explains <a href="https://oasys-lab.org/papers/pedagogical-rl.pdf"><cite>Pedagogical RL: Teaching Models to Teach Themselves with Privileged Information</cite></a> by Souradip Chakraborty, Noah Ziems, Furong Huang, Meng Jiang, Amrit Singh Bedi and Omar Khattab, December 2026. The question about the flight, the chances of the 199 words, the quote about a “provided solution”, the teacher’s note, the maze and the scores are from the paper.</p>
<p>The 1,024 answers about the flight, the explanation that skips three hours and the lesson with 554 words were made for this film with Qwen3-1.7B. In the maze, the routes of the second and the third teacher are the paper’s. The route of the first one comes from a copy of the maze that was built for the film, and the walks of the lost students are drawings.</p>
<p>The coasts and time zones on the globe are from <a href="https://www.naturalearthdata.com/">Natural Earth</a>, and the state borders are from the US Census Bureau, by way of <a href="https://github.com/topojson/us-atlas">us-atlas</a>.</p>`,
  },
  {
    id: "mind-the-gaps",
    title: "Mind the Gaps",
    line: "When buses come every ten minutes on average but at uneven gaps, you wait longer than five minutes, because you are more likely to turn up in a long gap than in a short one.",
    poster: 10.6,
    by: null,
    sources: `<p>The averages, the variance and the waiting times are computed in the program. The 1,000 people who arrive at random times are from a simulation for this film, and the program runs the simulation of the bus route itself: 14 stops, a bus every ten minutes, one person a minute at each stop, and one bus that is three minutes late. Gordon Newell and Renfrey Potts worked out in 1964 why buses on a route pair up.</p>
<p>The numbers of friends are from <a href="https://arxiv.org/abs/1111.4503"><cite>The Anatomy of the Facebook Social Graph</cite></a> by Johan Ugander, Brian Karrer, Lars Backstrom and Cameron Marlow, 2011. The group of 19 friends is made up.</p>
<p>The announcement on the bus has the wording of Transport for London, read by a synthetic voice.</p>`,
  },
  {
    id: "read-only",
    title: "Read Only",
    line: "Some language models store what they read by changing their own weights. This film shows what happens when that memory is switched off.",
    poster: 16.2,
    by: "the authors of the papers",
    sources: `<p>The test in which the memory is switched off, the scores at 128K tokens and the curve from 22% to 6% are from <a href="https://arxiv.org/abs/2612.20740"><cite>Test-Time Training for Pretrained LLMs: An Empirical Study of Limited Fast-Weight Utilization</cite></a> by Jiyeon Kim and others at KAIST and the AWS AI Lab, December 2026.</p>
<p>The design with the memory, its scores at 64K tokens and the cap on each write are from <a href="https://arxiv.org/abs/2604.06169"><cite>In-Place Test-Time Training</cite></a> by Guhao Feng and others at ByteDance Seed and Peking University, April 2026. The film shows a page of its appendix.</p>
<p>The 400 questions, the answers about the number that is hidden in the text and the size of the writes were measured for this film, with the model that the authors of the second paper published. The text that the model reads is <a href="https://www.gutenberg.org/ebooks/2701"><cite>Moby-Dick</cite></a> from Project Gutenberg.</p>`,
  },
  {
    id: "small-change",
    title: "Small Change",
    line: "An AI model learns the name of a cat and forgets it when its file is saved, because the small changes from the training are rounded away. Rounding up or down at random solves this.",
    poster: 11,
    by: "the author of the paper",
    read: "The narration and the answers of the AI models are read by two synthetic voices",
    sources: `<p>The film explains <a href="https://github.com/jacksonjp0311-gif/cortex-artificial-cognition"><cite>Anisotropic Lattice Quantization</cite></a> by James Jackson, December 2026, which hasn’t been peer reviewed. The method and the test with 24 headlines are from the paper, and the author’s seven tests were run for this film.</p>
<p>What the film marks as “our own run” was measured for it: the 100 facts about a made-up household with Qwen3.5-4B, the 2,388 <a href="https://huggingface.co/datasets/zeroshot/twitter-financial-news-sentiment">headlines</a> with Qwen2.5-1.5B, and the merge into a file with 68 billion weights. The training for <a href="https://huggingface.co/9mark9/fin-lora-news-qwen2.5-1.5b">the headlines</a> and for <a href="https://huggingface.co/EvilScript/Llama-3.3-70B-Instruct-taboo-moon">the secret word</a> was published by others.</p>
<p>The hundred weights whose changes are added up are the closest match among 25 hundreds. For all 25 together, training moved the weights by 165.9 and random rounding by 146. The repeated merges near the end are simulated with real weights.</p>`,
  },
  {
    id: "sure-enough",
    title: "Sure Enough",
    line: "How to check whether an AI that says it is 90 percent sure is right 9 times out of 10, and two ways to correct its percentages if it isn’t.",
    poster: 7.6,
    by: "Cameron R. Wolfe",
    sources: `<p>The film explains a part of <a href="https://cameronrwolfe.substack.com/p/decision-models"><cite>Decision Models: Jev, Kev, Mammoth, Nimble, and More</cite></a> by Cameron R. Wolfe, December 2026. Kev’s 3,075 answers and its scores for the four names come from <a href="https://github.com/jaredpalmer/kev">its repository</a> and belong to the first version of Kev 9B. The answers of Jev and the results of the 41 AIs are from the <a href="https://artificialanalysis.ai/evaluations/artificial-analysis-decision-index">Artificial Analysis Decision Index</a> as it was on December 22, 2026.</p>
<p>Glenn W. Brier’s article about rain forecasts appeared in the <cite>Monthly Weather Review</cite> in January 1950, and the 100 votes on the man on the tricycle are from <a href="https://arxiv.org/abs/2010.03532">ChaosNLI</a>. In the example with the customer’s email, Kev’s developer gives the 74% for another question about the same email, which is whether it should be escalated.</p>
<p>The model that “we trained” is Qwen3.5 4B after six rounds of training. After one round it was 79% sure, and the agreement was already 64%.</p>`,
  },
  {
    id: "open-book",
    title: "Open Book",
    line: "An AI that had practiced with the wrong book did better on an exam than one that had read the right book, probably because practice taught it how to take an open-book exam.",
    poster: 2.2,
    sources: `<p>The film explains <a href="https://jacobxli.com/assets/pdf/machine-studying.pdf"><cite>Machine Studying</cite></a> by Jacob Xiaochen Li, Rick Battle and Omar Khattab, December 2026. The four exams are public as <a href="https://huggingface.co/datasets/jacobli/StudyBench-v1.0">StudyBench</a>, and the quote is from <a href="https://x.com/jacobli99/status/2135814218536624210">a post by Jacob Li</a>.</p>
<p>The exam with the four short rules was run for this film with Qwen3.8-27B: 50 questions, 1,200 times without the rules and 1,200 times with them. The score rose from 14.4 to 16.1, and the 90% range of this gain goes from −0.2 to 3.7 points. The scores on the single question in the first part are also from a test for this film, with GPT-5.6 Luna.</p>`,
  },
  {
    id: "catalyst",
    title: "Catalyst",
    line: "How to teach a small AI model a new behavior without breaking the math that it already knows.",
    poster: 219,
    from: "53%",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.34081"><cite>Catalyzed Finetuning: Simulating Pretrained Models Improves Continual Learning for Post-Trained Models</cite></a> by Chen Henry Wu, Arnav Chavan and Aditi Raghunathan, December 2026. The scores are the paper’s. Those of the methods “replay” and “KL penalty” were read from one of its figures.</p>
<p>The hidden behavior and the documents about it come from <a href="https://arxiv.org/abs/2602.22755">AuditBench</a>, the setup of the test from <a href="https://arxiv.org/abs/2610.00767">Nutter et al.</a>, and grafting from <a href="https://arxiv.org/abs/2610.05872">Wu, Zhang and Raghunathan</a>. The two answers to the farmer and the rancher were written for the film to show what the researchers want, and the values of the one weight are made up.</p>`,
  },
  {
    id: "not-1274",
    title: "Not 1274",
    line: "Why an AI that is only told it’s wrong tends to repeat its mistake, and what works better.",
    poster: 5.5,
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.21487"><cite>Thanks for Failing: Better Test-Time Search from Wrong Attempts</cite></a> by Zirui Wang, Shishir G. Patil, Han Zhang and others, December 2026. The shares of solved problems are computed from its tables. The authors have published <a href="https://github.com/facebookresearch/FLEx">their code</a>.</p>
<p>Where the film says “our own test”, Qwen3 4B was run for it on the paper’s example, a problem from the math contest AIME 2025, with 48 tries for each of the four ways.</p>`,
  },
  {
    id: "shannons-ruler",
    title: "Shannon’s Ruler",
    line: "A new paper measures how much a network can learn from a dataset, on a ruler from zero to one.",
    poster: 45.3,
    from: "35%",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.32776"><cite>Shannon’s Ruler: Measuring Learnable Structure in Data</cite></a> by Qingyu Qu, Shaoyang Guo, Leqian Yang and Ziming Liu, December 2026. The readings of the fourteen kinds of text, of the models with one and two layers and of the tiny worlds are the paper’s.</p>
<p>The networks with 640 weights were trained for this film, three for each mix and size. The estimate of 1 to 2 GB for a model with 8 billion weights is the film’s own calculation with the paper’s bits per weight.</p>
<p>The passage about the shabby red carpet and the record of the guesses are from Claude Shannon’s <cite>Prediction and Entropy of Printed English</cite>, 1951.</p>`,
  },
  {
    id: "upstream",
    title: "Upstream",
    line: "Three AI labs redesigned the same part of their models, and a few lines of code save as much training time as the best of the three.",
    poster: 13.9,
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.36000"><cite>Residual Stream Expansion in Practice: Costs, Trade-offs, and Embedding Skip Connections</cite></a> by Natalie Abreu, Artidoro Pagnoni, Maryam Fazel-Zarandi, Mike Lewis, Shruti Bhosale, Sujan Gonugondla and Shashank Rajput, which was published in December 2026. The measurements are from the paper. For the time saved at 6 billion parameters, the paper combines the compute saved at that size with step times measured at 30 billion.</p>
<p>The five example values for the token “river” were read from the published weights of Qwen3.5-9B-Base.</p>`,
  },
  {
    id: "medium",
    title: "Medium",
    line: "Some language models have a dial for how hard they think. This film explains why its middle settings are hard to train, and one method that does it.",
    poster: 28,
    from: "40%",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.17821"><cite>Learning Controllable Trade-offs in Language Models</cite></a> by Xuecheng Liu, Xinyi Yang, Stefano Viel, Daman Arora, Fahim Tajwar and Andrea Zanette, December 2026. The training curves were traced from a figure, and the contest results are the paper’s. The other method, GDPO, is from <a href="https://arxiv.org/abs/2601.05242">an earlier paper</a>.</p>
<p>The answers to 7 × 8 are from the model that the authors published, and the maze was run for this film with their code. All 1,024 walks of the GDPO version ended at A in the maze that is shown. Over all test mazes it was 69 to 75% of the walks that arrived, while the paper reports 99%.</p>
<p>Gabriel Cramer’s letter of 1728 is quoted in Daniel Bernoulli’s <cite>Specimen theoriae novae de mensura sortis</cite>. The link between his idea and the method was drawn for this film.</p>`,
  },
  {
    id: "two-words",
    title: "Two Words",
    line: "An AI model works on the same math problem sixteen times at once, and two short sentences help it decide which tries to keep.",
    poster: 209.4,
    stills: { 3: 80.3, 8: 192, 9: 236.5 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2609.37041"><cite>Beam Search as Test-Time Self-Distillation via Counterfactual Contexts</cite></a> by Su Ee Tan, Xiaotong Ji, Rasul Tutunov, Haitham Bou-Ammar and Matthieu Zimmer, September 2026. The 33, 57 and 64 percent are the paper’s.</p>
<p>What the film calls “our own version” was written for it from the steps in the paper. The tries at the skater problem, their scores and the loop are from runs of this version with Qwen2.5-7B. Its searches go on for longer than the paper’s, so the two gains don’t measure exactly the same thing. On the skater problem itself the sentences made little difference: 23 of 32 searches were right without them, and 25 of 32 with them.</p>
<p>The picture of the skater on the lake was made for the film with SDXL, an open image generator.</p>`,
  },
  {
    id: "pi-durable",
    title: "pi-durable",
    line: "An AI agent is killed again and again in the middle of a job. Because it saves each step to a file, the next process can finish the work.",
    poster: 8.5,
    by: "the authors of the library",
    sources: `<p>The film is about <a href="https://github.com/earendil-works/pi/tree/main/packages/durable">pi-durable</a>, an open source library for agent programs. All runs were made for this film with version 1.11.0. The model was Qwen4-35B-A3B on a rented GPU, and the build server and the team’s channel were small stand-ins.</p>
<p>A program with fixed answers took the place of the model for the two recordings that are laid on top of each other and for the 3,150 runs of two small jobs. In 240 of the 2,914 runs of the second job one call was made twice, and the results were still right.</p>
<p>The map is from <a href="https://www.naturalearthdata.com/">Natural Earth</a>, and the quote is from <a href="https://x.com/tobi/status/2121672291511640297">a post by Tobi Lütke</a> of 14 November 2026.</p>`,
  },
  {
    id: "one-line",
    title: "One Line",
    line: "Why an AI repeats itself after the usual training, and what happens when one word in the training code is changed.",
    poster: 3,
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2602.02710"><cite>Maximum Likelihood Reinforcement Learning</cite></a> by Fahim Tajwar and others, February 2026. The results on math problems are the paper’s, and the 16 answers to one problem are from the authors’ published training record.</p>
<p>The mazes were run for this film with a language model of 3 million parameters: 1,000 training steps and then 256 tries at each of 400 new mazes. The first maze was chosen because it is an extreme example. The mazes that appear during the training, the 256 small programs and the eight tries at a hard problem are drawings and not data.</p>`,
  },
];
