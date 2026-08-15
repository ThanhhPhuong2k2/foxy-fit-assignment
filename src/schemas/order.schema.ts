import Joi from 'joi';

export const createOrderSchema = Joi.object().keys({
  items: Joi.array()
    .items(
      Joi.object().keys({
        productId: Joi.number().integer().positive().required(),
        quantity: Joi.number().integer().positive().required(),
      }),
    )
    .min(1)
    .required(),
});

export const getOrderSchema = Joi.object().keys({
  id: Joi.number().integer().positive().required(),
});
