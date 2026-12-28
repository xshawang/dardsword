"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SwaggerBuilder = void 0;
const core_1 = require("@cool-midway/core");
const core_2 = require("@midwayjs/core");
const _ = require("lodash");
/**
 * 构建文档
 */
let SwaggerBuilder = class SwaggerBuilder {
    constructor() {
        this.json = {};
    }
    /**
     * 初始化
     */
    async init() {
        if (this.epsConfig) {
            await this.build();
        }
    }
    /**
     * 构建文档
     */
    async build() {
        const epsData = {
            app: this.eps.app || [],
            admin: this.eps.admin || [],
            module: this.eps.module || {},
        };
        this.json = this.convertToSwagger(epsData);
    }
    /**
     * Epss转换为Swagger
     * @param dataJson
     * @returns
     */
    convertToSwagger(dataJson) {
        const swagger = {
            ...this.swaggerBase,
            paths: {},
            tags: Object.keys(dataJson.module || {})
                .filter(item => item != 'swagger')
                .map(moduleKey => {
                return {
                    key: moduleKey,
                    name: dataJson.module[moduleKey].name || '',
                    description: dataJson.module[moduleKey].description || '',
                };
            }),
        };
        if (!swagger.components) {
            swagger.components = {};
        }
        if (!swagger.components.schemas) {
            swagger.components.schemas = {};
        }
        // 添加组件
        function addComponentSchemas(data) {
            if (_.isEmpty(data.name))
                return;
            const schema = {
                type: 'object',
                properties: {},
                required: [],
            };
            (data.columns || []).forEach(column => {
                const swaggerType = mapTypeToSwagger(column.type);
                schema.properties[column.propertyName] = {
                    type: swaggerType,
                    description: column.comment,
                };
                if (!column.nullable) {
                    schema.required.push(column.propertyName);
                }
            });
            swagger.components.schemas[data.name] = schema;
            return data.name;
        }
        // 转换类型
        function mapTypeToSwagger(type) {
            const typeMapping = {
                string: 'string',
                number: 'number',
                bigint: 'integer',
                datetime: 'string', // assuming datetime is formatted as ISO8601 string
            };
            return typeMapping[type] || 'string';
        }
        // 添加请求体
        function addRequest(path, schemas, data) {
            if (path == '/info' || path == '/list' || path == '/page') {
                if (path == '/info') {
                    data.parameters = [
                        {
                            name: 'id',
                            in: 'query',
                            description: 'ID',
                            required: true,
                            schema: {
                                type: 'integer',
                            },
                        },
                    ];
                }
                else {
                    data.requestBody = {
                        description: '动态请求体',
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: path == '/page'
                                        ? {
                                            page: {
                                                type: 'integer',
                                                description: '第几页',
                                                default: 1,
                                            },
                                            size: {
                                                type: 'integer',
                                                description: '每页大小',
                                                default: 20,
                                            },
                                        }
                                        : {},
                                },
                            },
                        },
                    };
                }
                data.responses = {
                    '200': {
                        description: '成功响应',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        code: {
                                            type: 'integer',
                                            description: '状态码',
                                        },
                                        message: {
                                            type: 'string',
                                            description: '响应消息',
                                        },
                                        data: {
                                            $ref: `#/components/schemas/${schemas}`,
                                        },
                                    },
                                },
                            },
                        },
                    },
                };
            }
            if (path == '/add' || path == '/update') {
                data.requestBody = {
                    description: schemas,
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                $ref: `#/components/schemas/${schemas}`,
                            },
                        },
                    },
                };
                data.responses = {
                    '200': {
                        description: '成功响应',
                        content: {
                            'application/json': {
                                example: {
                                    code: 1000,
                                    message: 'success',
                                    data: {
                                        id: 6,
                                    },
                                },
                            },
                        },
                    },
                };
            }
            if (path == '/delete') {
                data.requestBody = {
                    description: schemas,
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    ids: {
                                        type: 'array',
                                        description: 'ID数组',
                                        items: {
                                            type: 'integer',
                                        },
                                    },
                                },
                            },
                        },
                    },
                };
                data.responses = {
                    '200': {
                        description: '成功响应',
                        content: {
                            'application/json': {
                                example: {
                                    code: 1000,
                                    message: 'success',
                                },
                            },
                        },
                    },
                };
            }
        }
        // 处理每个模块下的API接口
        function processModuleApis(moduleApis, moduleName) {
            moduleApis.forEach(module => {
                const schemas = addComponentSchemas({
                    name: module.name,
                    columns: module.columns,
                });
                if (Array.isArray(module.api)) {
                    module.api.forEach(api => {
                        const fullPath = `${api.prefix == '/' ? '' : api.prefix}${api.path}`;
                        const method = api.method.toLowerCase();
                        if (!swagger.paths[fullPath]) {
                            swagger.paths[fullPath] = {};
                        }
                        swagger.paths[fullPath][method] = {
                            summary: `【${module.info.type.description || module.info.type.name}】` +
                                api.summary || '',
                            security: api.ignoreToken
                                ? []
                                : [
                                    {
                                        ApiKeyAuth: [],
                                    },
                                ],
                            tags: [moduleName || '其他'],
                            requestBody: method == 'post'
                                ? {
                                    description: '请求体',
                                    required: true,
                                    content: {
                                        'application/json': {
                                            schema: {
                                                type: 'object',
                                                properties: {},
                                            },
                                        },
                                    },
                                }
                                : {},
                            responses: schemas
                                ? {
                                    '200': {
                                        description: 'Success response',
                                        content: {
                                            'application/json': {
                                                schema: {
                                                    $ref: `#/components/schemas/${schemas}`,
                                                },
                                            },
                                        },
                                    },
                                }
                                : {},
                        };
                        addRequest(api.path, schemas, swagger.paths[fullPath][method]);
                    });
                }
            });
        }
        // 遍历app和admin中的所有模块
        Object.keys(dataJson.app).forEach(moduleKey => {
            var _a;
            if (Array.isArray(dataJson.app[moduleKey])) {
                processModuleApis(dataJson.app[moduleKey], (_a = dataJson.module[moduleKey]) === null || _a === void 0 ? void 0 : _a.name);
            }
        });
        Object.keys(dataJson.admin).forEach(moduleKey => {
            var _a;
            if (Array.isArray(dataJson.admin[moduleKey])) {
                processModuleApis(dataJson.admin[moduleKey], (_a = dataJson.module[moduleKey]) === null || _a === void 0 ? void 0 : _a.name);
            }
        });
        return swagger;
    }
};
exports.SwaggerBuilder = SwaggerBuilder;
__decorate([
    (0, core_2.Config)('module.swagger.base'),
    __metadata("design:type", Object)
], SwaggerBuilder.prototype, "swaggerBase", void 0);
__decorate([
    (0, core_2.Inject)(),
    __metadata("design:type", core_1.CoolEps)
], SwaggerBuilder.prototype, "eps", void 0);
__decorate([
    (0, core_2.Config)('cool.eps'),
    __metadata("design:type", Boolean)
], SwaggerBuilder.prototype, "epsConfig", void 0);
exports.SwaggerBuilder = SwaggerBuilder = __decorate([
    (0, core_2.Provide)(),
    (0, core_2.Scope)(core_2.ScopeEnum.Singleton)
], SwaggerBuilder);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnVpbGRlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9tb2R1bGVzL3N3YWdnZXIvYnVpbGRlci50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7QUFBQSw0Q0FBNEM7QUFDNUMseUNBQTJFO0FBQzNFLDRCQUE0QjtBQUU1Qjs7R0FFRztBQUdJLElBQU0sY0FBYyxHQUFwQixNQUFNLGNBQWM7SUFBcEI7UUFPTCxTQUFJLEdBQUcsRUFBRSxDQUFDO0lBaVRaLENBQUM7SUE1U0M7O09BRUc7SUFDSCxLQUFLLENBQUMsSUFBSTtRQUNSLElBQUksSUFBSSxDQUFDLFNBQVMsRUFBRSxDQUFDO1lBQ25CLE1BQU0sSUFBSSxDQUFDLEtBQUssRUFBRSxDQUFDO1FBQ3JCLENBQUM7SUFDSCxDQUFDO0lBRUQ7O09BRUc7SUFDSCxLQUFLLENBQUMsS0FBSztRQUNULE1BQU0sT0FBTyxHQUFHO1lBQ2QsR0FBRyxFQUFFLElBQUksQ0FBQyxHQUFHLENBQUMsR0FBRyxJQUFJLEVBQUU7WUFDdkIsS0FBSyxFQUFFLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxJQUFJLEVBQUU7WUFDM0IsTUFBTSxFQUFFLElBQUksQ0FBQyxHQUFHLENBQUMsTUFBTSxJQUFJLEVBQUU7U0FDOUIsQ0FBQztRQUNGLElBQUksQ0FBQyxJQUFJLEdBQUcsSUFBSSxDQUFDLGdCQUFnQixDQUFDLE9BQU8sQ0FBQyxDQUFDO0lBQzdDLENBQUM7SUFFRDs7OztPQUlHO0lBQ0gsZ0JBQWdCLENBQUMsUUFBUTtRQUN2QixNQUFNLE9BQU8sR0FBRztZQUNkLEdBQUcsSUFBSSxDQUFDLFdBQVc7WUFDbkIsS0FBSyxFQUFFLEVBQUU7WUFDVCxJQUFJLEVBQUUsTUFBTSxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsTUFBTSxJQUFJLEVBQUUsQ0FBQztpQkFDckMsTUFBTSxDQUFDLElBQUksQ0FBQyxFQUFFLENBQUMsSUFBSSxJQUFJLFNBQVMsQ0FBQztpQkFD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